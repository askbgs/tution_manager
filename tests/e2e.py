import os, json, datetime, urllib.request, urllib.error
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://localhost:3000'); KEY = os.environ['AUTOMATION_KEY']
SHOTS = os.environ.get('SHOTS', '/tmp/shots'); os.makedirs(SHOTS, exist_ok=True)

def api(path, body=None, key=KEY):
    r = urllib.request.Request(B + '/api/automation/' + path, data=json.dumps(body or {}).encode(), method='POST',
                               headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(r) as x: return x.status, json.load(x)
    except urllib.error.HTTPError as e: return e.code, None

def check(cond, name):
    print(('PASS ' if cond else 'FAIL ') + name); assert cond, name

OVERFLOW = '[...document.querySelectorAll("main *")].filter(e => !e.closest(".seg") && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.tagName + "." + e.className).slice(0, 5)'

with sync_playwright() as p:
    br = p.chromium.launch()
    def signup(inst, mail):
        pg = br.new_context(viewport={'width': 1280, 'height': 860}).new_page()
        pg.goto(B + '/signup'); pg.fill('[name=institute]', inst); pg.fill('[name=name]', 'Owner'); pg.fill('[name=email]', mail); pg.fill('[name=password]', 'secret-pass-1')
        pg.click('main button'); pg.wait_for_url(B + '/'); return pg
    def submit(pg, locator):
        pg.evaluate("document.querySelectorAll('.note').forEach(n => n.remove())")
        with pg.expect_response(lambda r: r.request.method == 'POST'): locator.click()
        pg.wait_for_function("() => document.querySelector('.note')"); pg.wait_for_load_state('networkidle')
        return pg.locator('.note').first.inner_text()
    def shot(pg, name, full=True): pg.screenshot(path=f'{SHOTS}/{name}.png', full_page=full)

    lp = br.new_page(viewport={'width': 1280, 'height': 800}); lp.goto(B + '/login'); lp.wait_for_timeout(2500); shot(lp, 'login', False); lp.close()
    a = signup('Trinco Science Academy', 'a@test.lk')
    check('Trinco Science Academy' in a.inner_text('.shell'), 'sign up and sign in')

    # Classes: separate add and edit pages
    a.goto(B + '/classes'); shot(a, 'classes-empty', False)
    a.goto(B + '/classes/new'); a.fill('[name=name]', 'A/L Physics'); a.fill('[name=subject]', 'Physics'); a.fill('[name=schedule]', 'Sat 8.00-10.00'); a.fill('[name=fee]', '2500.50')
    shot(a, 'class-new')
    check(submit(a, a.get_by_role('button', name='Add class')) == 'Saved' and 'A/L Physics' in a.inner_text('h1') and '/classes/' in a.url, 'add class page goes to the class')
    cls_url = a.url.split('?')[0]
    a.get_by_role('link', name='Edit').click(); a.wait_for_url('**/edit'); a.fill('[name=schedule]', 'Sat 8.00-10.30')
    check(submit(a, a.get_by_role('button', name='Save changes')) == 'Saved' and '8.00-10.30' in a.inner_text('.hero'), 'edit class page')
    a.goto(B + '/classes/new'); a.fill('[name=name]', 'O/L Maths'); a.fill('[name=fee]', '1500'); submit(a, a.get_by_role('button', name='Add class'))
    a.goto(B + '/classes/new'); a.fill('[name=name]', 'x'); a.fill('[name=fee]', 'abc')
    check('valid amount' in submit(a, a.get_by_role('button', name='Add class')) and a.url.split('?')[0].endswith('/classes/new'), 'class error stays on form')

    # Students: import page
    csv = 'name,parent_name,parent_phone,parent_email,channel,language,consent,class\nKavin,Raj,0771234567,,whatsapp,ta,yes,A/L Physics\nNimal,Perera,0712345678,,sms,en,yes,A/L Physics\nNo Consent,X,0751234567,,sms,en,no,A/L Physics\n'
    def imp(text):
        a.goto(B + '/students/import'); a.set_input_files('[name=file]', files=[{'name': 's.csv', 'mimeType': 'text/csv', 'buffer': text.encode()}])
        return submit(a, a.get_by_role('button', name='Import CSV'))
    check('Row 3' in imp('name,parent_phone\nGood,0770000001\nBad,12\n') and a.url.split('?')[0].endswith('/students/import'), 'bad CSV error stays on import page')
    a.goto(B + '/students'); check(a.get_by_role('link', name='Good').count() == 0, 'bad CSV imports nothing')
    check('Imported 3' in imp(csv) and a.url.split('?')[0].endswith('/students'), 'CSV import')
    check('0 students, 3 already' in imp(csv), 're-import makes no duplicates')
    shot(a, 'import')

    # Students: add and edit pages
    a.goto(B + '/students'); a.get_by_role('button', name='Add student').click(); dlg = a.locator('dialog.dlg')
    check(dlg.is_visible(), 'add student opens a popup'); a.wait_for_timeout(400); shot(a, 'student-modal', False); check(a.evaluate("(() => { const b = document.querySelector('dialog.dlg .dlg-body'); return b.scrollHeight <= b.clientHeight + 1; })()"), 'popup fits without scrolling (desktop)')
    a.keyboard.press('Escape'); check(not dlg.is_visible(), 'Escape closes the popup')
    a.goto(B + '/students?add=1'); dlg.wait_for(state='visible'); a.wait_for_timeout(300); check(dlg.is_visible() and 'add=1' not in a.url, 'link opens the popup')
    dlg.locator('[name=name]').fill('Priya Test'); dlg.locator('[name=parent_phone]').fill('12')
    check('Invalid' in submit(a, dlg.get_by_role('button', name='Add student')) and dlg.is_visible(), 'popup shows error without closing')
    check(dlg.locator('[name=name]').input_value() == 'Priya Test', 'popup keeps typed values after an error'); shot(a, 'student-modal-error', False)
    dlg.locator('[name=parent_phone]').fill('076 555 1234')
    check(submit(a, dlg.get_by_role('button', name='Add student')) == 'Student added' and 'Priya Test' in a.inner_text('h1'), 'popup saves and opens the profile')
    a.get_by_role('link', name='Edit').click(); a.wait_for_url('**/edit'); shot(a, 'student-edit')
    a.fill('[name=parent_phone]', '12'); check('Invalid' in submit(a, a.get_by_role('button', name='Save changes')) and a.url.split('?')[0].endswith('/edit'), 'edit error stays on edit page')
    a.fill('[name=parent_phone]', '0765551234'); a.locator('.sform [name=active]').uncheck()
    r = submit(a, a.get_by_role('button', name='Save changes')); check(r == 'Saved' and 'Inactive' in a.inner_text('.hero'), 'edit student page')
    a.goto(B + '/students'); check(a.get_by_role('link', name='Priya Test').count() == 0, 'inactive hidden from active tab')
    a.goto(B + '/students?status=inactive'); check(a.get_by_role('link', name='Priya Test').count() == 1, 'inactive filter')
    a.goto(B + '/students?q=nim'); check(a.locator('.prow').count() == 1, 'search')

    # Fees
    a.goto(B + '/fees'); btn = a.get_by_role('button', name='Create monthly fees')
    check('3 fees created' in submit(a, btn), 'create monthly fees')
    a.goto(B + '/fees'); check('0 fees created' in submit(a, btn), 'fees not duplicated')
    row = lambda n: a.locator('.frow', has_text=n)
    a.goto(B + '/fees'); row('Nimal').locator('[name=amount]').fill('9999'); check('not more than' in submit(a, row('Nimal').get_by_role('button', name='Pay')), 'overpayment blocked')
    a.goto(B + '/fees'); row('Nimal').locator('[name=amount]').fill('1000'); check('receipt 1' in submit(a, row('Nimal').get_by_role('button', name='Pay')), 'part payment and receipt')
    check('1,500.50' in row('Nimal').inner_text(), 'balance correct to the cent')
    a.goto(B + '/fees?status=paid'); check(a.locator('.frow').count() == 0, 'paid filter'); a.goto(B + '/fees?status=unpaid'); check(a.locator('.frow').count() == 3, 'unpaid filter')

    # Attendance
    a.goto(B + '/attendance'); shot(a, 'attendance-pick', False)
    a.locator('.classpick a', has_text='A/L Physics').click(); a.wait_for_selector('.rlist')
    a.get_by_label('Kavin').uncheck(); check('1 / 3' in a.inner_text('.rollhead') or '2 / 3' in a.inner_text('.rollhead'), 'live present count')
    check('1 absent' in submit(a, a.get_by_role('button', name='Save attendance')), 'attendance saved')
    check(not a.get_by_label('Kavin').is_checked(), 'saved attendance shown again')
    shot(a, 'attendance')
    a.get_by_role('button', name='All present').click(); check(a.get_by_label('Kavin').is_checked(), 'mark all present')

    # Reminders
    a.goto(B + '/reminders'); check('not connected' in a.inner_text('.conn'), 'not connected before n8n checks in')
    a.goto(B + '/settings'); shot(a, 'settings'); a.fill('[name=remind_before]', '20'); submit(a, a.get_by_role('button', name='Save', exact=True))
    check(api('queue', key='wrong' * 8)[0] == 401, 'automation API rejects wrong key')
    first = api('queue')[1]['queued']; second = api('queue')[1]['queued']
    check(first == 2 and second == 0, f'fee reminders queued once ({first}, then {second})')
    a.goto(B + '/fees'); submit(a, row('Kavin').get_by_role('button', name='Pay'))
    msgs = api('pending')[1]['messages']
    check(any(m['kind'] == 'absent' and m['recipient'] == '+94771234567' and len(m['params']) == 4 for m in msgs), 'absence alert with normalised phone')
    fee = [m for m in msgs if m['kind'] != 'absent']
    check(len(fee) == 1 and 'Nimal' in fee[0]['body'] and '1,500.50' in fee[0]['body'] and len(fee[0]['params']) == 5, 'paid fee not chased; unpaid balance in reminder')
    check(not any('No Consent' in m['body'] for m in msgs), 'no message without consent')
    check(api('pending')[1]['messages'] == [], 'claimed messages are not handed out twice')
    check(api('result', {'id': msgs[0]['id'], 'ok': True})[1]['updated'] == 1, 'result recorded')
    check(api('result', {'id': msgs[1]['id'], 'ok': False, 'error': 'provider rejected'})[1]['updated'] == 1, 'failure recorded')
    a.goto(B + '/reminders'); check('n8n is connected' in a.inner_text('.conn'), 'connection status shown after n8n checks in'); check('Sent' in a.inner_text('.mlist') and 'Failed' in a.inner_text('.mlist'), 'message log'); shot(a, 'reminders')
    a.goto(B + '/reminders?status=failed'); check(a.locator('.mrow').count() == 1, 'reminder filter')
    check('Queued again' in submit(a, a.get_by_role('button', name='Retry')), 'retry failed message')

    # Pages for review
    a.goto(B + '/students'); shot(a, 'students')
    a.goto(B + '/classes'); shot(a, 'classes'); a.goto(cls_url); shot(a, 'class')
    a.goto(B + '/fees'); shot(a, 'fees', False)
    rhref = a.locator('a[href^="/receipts/"]').first.get_attribute('href'); a.goto(B + rhref); shot(a, 'receipt')

    # Isolation
    bp = signup('Other Institute', 'b@test.lk')
    bp.goto(B + '/students'); check('Kavin' not in bp.inner_text('main'), 'other institute sees no students')
    a.goto(B + '/students'); sid = a.get_by_role('link', name='Kavin').get_attribute('href')
    for path in [sid, sid + '/edit', cls_url.replace(B, ''), cls_url.replace(B, '') + '/edit', rhref]:
        r = bp.goto(B + path); check(r.status == 404 or 'Kavin' not in bp.inner_text('body') and 'Physics' not in bp.inner_text('main'), f'blocked for other institute: {path}')

    a.goto(B + '/'); shot(a, 'dashboard', False); check('3,500.50' in a.inner_text('main'), 'dashboard totals')
    a.goto(B + '/reports'); check('3,500.50' in a.inner_text('main'), 'reports'); shot(a, 'reports')

    # Phone layout, every page, in Tamil
    a.set_viewport_size({'width': 390, 'height': 820}); a.goto(B + '/students?add=1'); a.locator('dialog.dlg').wait_for(state='visible'); a.wait_for_timeout(400); shot(a, 'm-student-modal', False); check(a.evaluate("(() => { const b = document.querySelector('dialog.dlg .dlg-body'); return b.scrollHeight <= b.clientHeight + 1; })()"), 'popup fits without scrolling (phone)'); a.goto(B + '/students'); a.locator('.lang button:visible').first.click(); a.wait_for_selector('html[lang=ta]', state='attached')
    for path in ['/', '/students', sid, sid + '/edit', '/students/new', '/students/import', '/classes', cls_url.replace(B, ''), '/classes/new', '/attendance', f'/attendance?class={cls_url.rsplit("/", 1)[1]}', '/fees', '/reminders', '/reports', '/settings', rhref]:
        a.goto(B + path); wide = a.evaluate(OVERFLOW); check(not wide, f'no sideways overflow on phone: {path} {wide}')
    a.goto(B + '/fees'); check('கட்டணங்கள்' in a.inner_text('h1'), 'Tamil interface'); shot(a, 'm-fees')
    a.goto(B + f'/attendance?class={cls_url.rsplit("/", 1)[1]}'); shot(a, 'm-attendance')
    a.goto(B + '/classes'); shot(a, 'm-classes'); a.goto(B + '/reminders'); shot(a, 'm-reminders'); a.goto(B + sid + '/edit'); shot(a, 'm-student-edit')
    anon = br.new_page(); anon.goto(B + '/students/new'); check('/login' in anon.url, 'signed-out visitors redirected')
    br.close()
print('ALL PASSED')
