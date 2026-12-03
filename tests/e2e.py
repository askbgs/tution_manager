import os, json, datetime, urllib.request, urllib.error
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://localhost:3000'); KEY = os.environ['AUTOMATION_KEY']
SHOTS = os.environ.get('SHOTS', '/tmp/shots'); os.makedirs(SHOTS, exist_ok=True)
now = datetime.datetime.now(ZoneInfo('Asia/Colombo')); month = now.strftime('%Y-%m')

def api(path, body=None, key=KEY):
    r = urllib.request.Request(B + '/api/automation/' + path, data=json.dumps(body or {}).encode(), method='POST',
                               headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(r) as x: return x.status, json.load(x)
    except urllib.error.HTTPError as e: return e.code, None

def check(cond, name):
    print(('PASS ' if cond else 'FAIL ') + name); assert cond, name

with sync_playwright() as p:
    br = p.chromium.launch()
    def signup(inst, mail):
        pg = br.new_context(viewport={'width': 1100, 'height': 800}).new_page()
        pg.goto(B + '/signup'); pg.fill('[name=institute]', inst); pg.fill('[name=name]', 'Owner'); pg.fill('[name=email]', mail); pg.fill('[name=password]', 'secret-pass-1')
        pg.click('main button'); pg.wait_for_url(B + '/'); return pg
    def submit(pg, locator):
        before = pg.url
        with pg.expect_response(lambda r: r.request.method == 'POST'): locator.click()
        pg.wait_for_function("() => document.querySelector('.note')"); pg.wait_for_load_state('networkidle')
        return pg.locator('.note').first.inner_text()
    lp = br.new_page(viewport={'width': 1280, 'height': 800}); lp.goto(B + '/login'); lp.wait_for_timeout(2500); lp.screenshot(path=SHOTS + '/login.png')
    lp.set_viewport_size({'width': 390, 'height': 800}); lp.screenshot(path=SHOTS + '/login-mobile.png'); lp.close()
    a = signup('Trinco Science Academy', 'a@test.lk')
    check('Trinco Science Academy' in a.inner_text('.shell'), 'sign up and sign in'); a.screenshot(path=SHOTS + '/shell.png')

    a.goto(B + '/classes'); f = a.locator('form.card').last
    f.locator('[name=name]').fill('A/L Physics'); f.locator('[name=fee]').fill('2500.50')
    check(submit(a, f.locator('button')) == 'Saved', 'add class')

    csv = 'name,parent_name,parent_phone,parent_email,channel,language,consent,class\nKavin,Raj,0771234567,,whatsapp,ta,yes,A/L Physics\nNimal,Perera,0712345678,,sms,en,yes,A/L Physics\nNo Consent,X,0751234567,,sms,en,no,A/L Physics\n'
    def imp(text):
        a.goto(B + '/students'); a.set_input_files('[name=file]', files=[{'name': 's.csv', 'mimeType': 'text/csv', 'buffer': text.encode()}])
        return submit(a, a.get_by_role('button', name='Import CSV'))
    check('Row 3' in imp('name,parent_phone\nGood,0770000001\nBad,12\n') and a.get_by_role('link', name='Good').count() == 0, 'bad CSV imports nothing')
    check('Imported 3' in imp(csv), 'CSV import')
    check('0 students, 3 already' in imp(csv), 're-import makes no duplicates')

    a.goto(B + '/students'); a.screenshot(path=SHOTS + '/students.png', full_page=True)
    a.get_by_role('link', name='Nimal').click(); a.wait_for_selector('.hero'); a.screenshot(path=SHOTS + '/student.png', full_page=True)
    a.goto(B + '/students'); f = a.locator('#add form'); f.locator('[name=name]').fill('Priya Test'); f.locator('[name=parent_phone]').fill('076 555 1234')
    check(submit(a, f.get_by_role('button', name='Add student')) == 'Saved' and a.get_by_role('link', name='Priya Test').count() == 1, 'add student form')
    a.get_by_role('link', name='Priya Test').click(); a.wait_for_selector('.hero'); a.locator('.sform [name=active]').uncheck()
    check(submit(a, a.get_by_role('button', name='Save changes')) == 'Saved', 'edit student'); a.goto(B + '/students'); check(a.get_by_role('link', name='Priya Test').count() == 0, 'inactive hidden from active tab')
    a.goto(B + '/students?status=inactive'); check(a.get_by_role('link', name='Priya Test').count() == 1, 'inactive filter')
    a.goto(B + '/students?q=nim'); check(a.locator('.prow').count() == 1, 'search')
    a.goto(B + '/fees'); btn = a.get_by_role('button', name='Create monthly fees')
    check('3 fees created' in submit(a, btn), 'create monthly fees')
    a.goto(B + '/fees'); check('0 fees created' in submit(a, btn), 'fees not duplicated')

    row = lambda n: a.locator('tbody tr', has_text=n)
    a.goto(B + '/fees'); row('Nimal').locator('[name=amount]').fill('9999'); check('not more than' in submit(a, row('Nimal').locator('button')), 'overpayment blocked')
    a.goto(B + '/fees'); row('Nimal').locator('[name=amount]').fill('1000'); check('receipt 1' in submit(a, row('Nimal').locator('button')), 'part payment and receipt')
    check('1,500.50' in row('Nimal').inner_text(), 'balance correct to the cent')
    a.screenshot(path=SHOTS + '/fees.png')

    a.goto(B + '/attendance'); a.select_option('[name=class]', label='A/L Physics'); a.get_by_role('button', name='Show').click(); a.wait_for_selector('[name=present]')
    a.get_by_label('Kavin').uncheck(); check('1 absent' in submit(a, a.get_by_role('button', name='Save attendance')), 'attendance saved')

    check(api('queue', key='wrong' * 8)[0] == 401, 'automation API rejects wrong key')
    a.goto(B + '/settings'); a.fill('[name=remind_before]', '20'); submit(a, a.get_by_role('button', name='Save').first)
    first = api('queue')[1]['queued']; second = api('queue')[1]['queued']
    # Between the 1st and the 20th-day window before the 10th, both consenting students are due.
    check(first == 2 and second == 0, f'fee reminders queued once ({first}, then {second})')
    a.goto(B + '/fees'); row('Kavin').locator('button').click(); a.wait_for_selector('.note')
    msgs = api('pending')[1]['messages']
    check(any(m['kind'] == 'absent' and m['recipient'] == '+94771234567' and len(m['params']) == 4 for m in msgs), 'absence alert with normalised phone')
    fee = [m for m in msgs if m['kind'] != 'absent']
    check(len(fee) == 1 and 'Nimal' in fee[0]['body'] and '1,500.50' in fee[0]['body'] and len(fee[0]['params']) == 5, 'paid fee not chased; unpaid balance in reminder')
    check(not any('No Consent' in m['body'] for m in msgs), 'no message without consent')
    check(api('pending')[1]['messages'] == [], 'claimed messages are not handed out twice')
    check(api('result', {'id': msgs[0]['id'], 'ok': True})[1]['updated'] == 1, 'result recorded')
    a.goto(B + '/reminders'); check('sent' in a.inner_text('tbody'), 'message log')
    a.screenshot(path=SHOTS + '/reminders.png')

    # Isolation: a second institute must not see or touch the first one's data
    b = signup('Other Institute', 'b@test.lk')
    b.goto(B + '/students'); check('Kavin' not in b.inner_text('main'), 'other institute sees no students')
    a.goto(B + '/students'); sid = a.get_by_role('link', name='Kavin').get_attribute('href')
    r = b.goto(B + sid); check(r.status == 404 or 'Kavin' not in b.inner_text('body'), 'direct URL to another institute blocked')
    a.goto(B + '/fees'); rhref = a.locator('a[href^="/receipts/"]').first.get_attribute('href')
    r = b.goto(B + rhref); check(r.status == 404 or 'Nimal' not in b.inner_text('body'), 'receipt of another institute blocked')

    a.goto(B + '/'); a.screenshot(path=SHOTS + '/dashboard.png'); check('3,500.50' in a.inner_text('main'), 'dashboard totals')
    a.goto(B + '/reports'); check('3,500.50' in a.inner_text('main'), 'reports')
    a.set_viewport_size({'width': 390, 'height': 800}); a.locator('.lang button:visible').first.click(); a.wait_for_selector('html[lang=ta]', state='attached'); a.goto(B + '/students'); a.screenshot(path=SHOTS + '/mobile-tamil.png'); a.goto(B + '/students'); wide = a.evaluate('[...document.querySelectorAll("main *")].filter(e => !e.closest(".seg") && e.getBoundingClientRect().right > 391).map(e => e.tagName + "." + e.className + " " + Math.round(e.getBoundingClientRect().right)).slice(0, 8)'); print(wide); check(not wide, 'no sideways overflow on phone'); a.screenshot(path=SHOTS + '/mobile-students.png', full_page=True); a.get_by_role('link', name='Nimal').click(); a.wait_for_selector('.hero'); a.screenshot(path=SHOTS + '/mobile-student.png', full_page=True); a.goto(B + '/fees'); a.screenshot(path=SHOTS + '/mobile-fees.png'); a.get_by_role('button', name='மேலும்').click(); a.wait_for_selector('.sheet'); a.wait_for_timeout(600); a.screenshot(path=SHOTS + '/mobile-more.png')
    check('கட்டணங்கள்' in a.inner_text('h1'), 'Tamil interface')
    anon = br.new_page(); anon.goto(B + '/students'); check('/login' in anon.url, 'signed-out visitors redirected')
    br.close()
print('ALL PASSED')
