import os, re, json, datetime, subprocess, threading, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler, HTTPServer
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

HOOK = []
class Hook(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get('content-length', 0)))
        HOOK.append({'auth': self.headers.get('authorization'), **json.loads(body)}); self.send_response(200); self.end_headers(); self.wfile.write(b'{"ok":true}')
    def log_message(self, *a): pass
threading.Thread(target=HTTPServer(('127.0.0.1', 3199), Hook).serve_forever, daemon=True).start()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def plan(*args): return subprocess.run(['node', 'scripts/plan.mjs', *args], capture_output=True, text=True, cwd=ROOT).stdout
OVERFLOW = '[...document.querySelectorAll("main *")].filter(e => !e.closest(".seg") && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.tagName + "." + e.className).slice(0, 5)'

with sync_playwright() as p:
    br = p.chromium.launch()
    def signup(inst, mail):
        pg = br.new_context(viewport={'width': 1280, 'height': 860}).new_page()
        pg.goto(B + '/signup'); pg.fill('[name=institute]', inst); pg.fill('[name=name]', 'Owner'); pg.fill('[name=email]', mail); pg.fill('[name=password]', 'secret-pass-1')
        pg.click('main button'); pg.wait_for_url(B + '/'); return pg
    def submit(pg, locator):
        with pg.expect_response(lambda r: r.request.method == 'POST'): locator.click()
        pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(200)
        pg.wait_for_function("() => document.querySelector('.note')")
        return pg.locator('.note').first.inner_text()
    def shot(pg, name, full=True): pg.screenshot(path=f'{SHOTS}/{name}.png', full_page=full)

    lp = br.new_page(viewport={'width': 1280, 'height': 800}); lp.goto(B + '/login'); lp.wait_for_timeout(2500); shot(lp, 'login', False); lp.close()
    a = signup('Trinco Science Academy', 'a@test.lk')
    check('Trinco Science Academy' in a.inner_text('.shell'), 'sign up and sign in')
    check('14 days left' in a.inner_text('.planbar'), 'new sign-up gets a 14-day trial')

    # Classes: separate add and edit pages
    a.goto(B + '/classes'); shot(a, 'classes-empty', False)
    def slot(i, days, start, end):
        row = a.locator('.slot').nth(i)
        for d in days: row.get_by_role('button', name=d, exact=True).click()
        row.locator('input[type=time]').nth(0).fill(start); row.locator('input[type=time]').nth(1).fill(end)
    a.goto(B + '/classes/new'); a.fill('[name=name]', 'A/L Physics'); a.fill('[name=subject]', 'Physics'); a.fill('[name=fee]', '2500.50')
    slot(0, ['Sat', 'Sun'], '08:00', '10:00'); a.get_by_role('button', name='Add another time').click(); slot(1, ['Wed'], '16:00', '18:00')
    shot(a, 'class-new')
    check(submit(a, a.get_by_role('button', name='Add class')) == 'Saved' and 'A/L Physics' in a.inner_text('h1') and '/classes/' in a.url, 'add class page goes to the class')
    hero = a.inner_text('.hero'); check('Sat' in hero and 'Sun' in hero and '8.00 AM – 10.00 AM' in hero and 'Wed' in hero and '4.00 PM – 6.00 PM' in hero, 'class shows each day and time')
    cls_url = a.url.split('?')[0]
    a.goto(B + '/classes'); check('Wed 4.00 PM – 6.00 PM · Sat, Sun 8.00 AM – 10.00 AM' in a.inner_text('.ccards'), 'class card shows a schedule summary')
    a.goto(cls_url + '/edit'); check(a.locator('.slot').count() == 2 and a.locator('.slot').nth(1).locator('.dchip.on').count() == 2 and a.locator('.slot').nth(0).locator('.dchip.on').inner_text() == 'Wed', 'edit page groups days with the same time')
    a.locator('.slot').nth(1).locator('input[type=time]').nth(1).fill('10:30')
    check(submit(a, a.get_by_role('button', name='Save changes')) == 'Saved' and '8.00 AM – 10.30 AM' in a.inner_text('.hero'), 'edit class times')
    a.goto(cls_url + '/edit'); a.get_by_role('button', name='Add another time').click(); slot(2, ['Sat'], '09:00', '11:00')
    check('overlap on Sat' in submit(a, a.get_by_role('button', name='Save changes')) and a.url.split('?')[0].endswith('/edit'), 'overlapping times on the same day are refused')
    a.goto(cls_url + '/edit'); a.get_by_role('button', name='Add another time').click(); r3 = a.locator('.slot').nth(2)
    r3.locator('input[type=time]').nth(0).fill('12:00'); r3.locator('input[type=time]').nth(1).fill('13:00')
    check('Choose at least one day' in a.inner_text('.slot:nth-child(4)') or 'Choose at least one day' in a.inner_text('.sched'), 'a time without a day is flagged in the form')
    check('at least one day' in submit(a, a.get_by_role('button', name='Save changes')), 'server refuses a time without a day')
    a.goto(cls_url + '/edit'); a.locator('.slot').nth(0).get_by_role('button', name='Remove 1').click()
    check(submit(a, a.get_by_role('button', name='Save changes')) == 'Saved' and 'Wed' not in a.inner_text('.hero'), 'remove a class time')
    TODAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][datetime.datetime.now(ZoneInfo('Asia/Colombo')).isoweekday() - 1]
    a.goto(B + '/classes/new'); a.fill('[name=name]', 'O/L Maths'); a.fill('[name=fee]', '1500'); slot(0, [TODAY], '16:00', '18:00'); submit(a, a.get_by_role('button', name='Add class'))
    a.goto(B + '/classes/new'); a.fill('[name=name]', 'No Times Class'); a.fill('[name=fee]', '100')
    check(submit(a, a.get_by_role('button', name='Add class')) == 'Saved' and 'No schedule' in a.inner_text('.hero'), 'class times are optional')
    a.goto(B + '/attendance'); first = a.locator('.classpick a').first.inner_text()
    check('O/L Maths' in first and 'Today' in first and '4.00 PM' in first, "today's classes come first with their time")
    a.goto(B + '/classes'); a.locator('.ccard', has_text='No Times Class').click(); a.wait_for_selector('.hero'); a.get_by_role('link', name='Edit').click(); a.wait_for_url('**/edit')
    a.locator('.sform [name=active]').uncheck(); submit(a, a.get_by_role('button', name='Save changes'))
    a.goto(B + '/classes/new'); a.fill('[name=name]', 'x'); a.fill('[name=fee]', 'abc')
    check('valid amount' in submit(a, a.get_by_role('button', name='Add class')) and a.url.split('?')[0].endswith('/classes/new'), 'class error stays on form')

    # Students: import page
    csv = 'name,parent_name,parent_phone,parent_email,channel,language,consent,class\nKavin,Raj,0771234567,,whatsapp,ta,yes,A/L Physics\nNimal,Perera,0712345678,,sms,en,yes,A/L Physics\nNo Consent,X,0751234567,nc@example.com,sms;email,en,no,A/L Physics\n'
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
    wa = dlg.locator('.chanopt.whatsapp'); check('on' in wa.get_attribute('class'), 'WhatsApp is chosen by default')
    wa.click(); check('on' in wa.get_attribute('class') and dlg.locator('.chanopt.on').count() == 1, 'the last way to send cannot be unticked')
    dlg.locator('.chanopt.sms').click(); check(dlg.locator('.chanopt.on').count() == 2, 'more than one way to send can be chosen')
    check(submit(a, dlg.get_by_role('button', name='Add student')) == 'Student added' and 'Priya Test' in a.inner_text('h1'), 'popup saves and opens the profile')
    check(a.locator('.hero ~ .kpis .chans .chan, .kpis .chans .chan').count() == 2, 'profile shows both ways to send')
    a.get_by_role('link', name='Edit').click(); a.wait_for_url('**/edit'); shot(a, 'student-edit')
    check(a.locator('.chanopt.on').count() == 2, 'edit page keeps the chosen ways to send')
    a.locator('.chanopt.email').click(); a.locator('.sform [name=consent]').check()
    check('Add the parent email' in submit(a, a.get_by_role('button', name='Save changes')), 'email needs a parent email address')
    a.evaluate("document.querySelectorAll('[name=channels]').forEach(e => e.remove())")
    check('Choose at least one way' in submit(a, a.get_by_role('button', name='Save changes')), 'server refuses a student with no way to send')
    a.locator('.sform [name=consent]').uncheck()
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

    # Today's class time goes into the absence alert (no message to parents for this edit)
    a.goto(cls_url + '/edit'); a.get_by_role('button', name='Add another time').click(); slot(1, [TODAY], '14:00', '15:00'); a.locator('[name=notify]').uncheck()
    check(submit(a, a.get_by_role('button', name='Save changes')) == 'Saved', 'class time for today added without telling parents')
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
    check(any(m['kind'] == 'absent' and m['recipient'] == '+94771234567' and len(m['params']) == 5 for m in msgs), 'absence alert with normalised phone')
    ab = [m for m in msgs if m['kind'] == 'absent'][0]; check(ab['params'][2] == '2.00 PM – 3.00 PM' and '(2.00 PM – 3.00 PM)' in ab['body'], f"absence alert includes the class time: {ab['body']}")
    fee = [m for m in msgs if m['kind'] != 'absent']
    check(len(fee) == 1 and 'Nimal' in fee[0]['body'] and '1,500.50' in fee[0]['body'] and len(fee[0]['params']) == 5, 'paid fee not chased; unpaid balance in reminder')
    check(not any('No Consent' in m['body'] for m in msgs), 'no message without consent')
    check(api('pending')[1]['messages'] == [], 'claimed messages are not handed out twice')
    check(api('result', {'id': msgs[0]['id'], 'ok': True})[1]['updated'] == 1, 'result recorded')
    check(api('result', {'id': msgs[1]['id'], 'ok': False, 'error': 'provider rejected'})[1]['updated'] == 1, 'failure recorded')
    a.goto(B + '/reminders'); check('Automate Workflow is connected' in a.inner_text('.conn') and 'n8n' not in a.inner_text('main'), 'connection status shown as Automate Workflow, no n8n on the client page'); check('Sent' in a.inner_text('.mlist') and 'Failed' in a.inner_text('.mlist'), 'message log'); shot(a, 'reminders')
    a.goto(B + '/reminders?status=failed'); check(a.locator('.mrow').count() == 1, 'reminder filter')
    check('Queued again' in submit(a, a.get_by_role('button', name='Retry')), 'retry failed message')
    api('pending')  # clear the queue

    # Class times to parents
    tt = lambda: [m for m in api('pending')[1]['messages'] if m['kind'] in ('timetable', 'timechange')]
    a.goto(cls_url); r = submit(a, a.get_by_role('button', name='Send class times to parents'))
    check('will be sent to 2 parents' in r, f'send class times to parents: {r}')
    a.goto(cls_url); submit(a, a.get_by_role('button', name='Send class times to parents'))
    ms = tt(); check(len(ms) == 2, f'sending again replaces the unsent copies ({len(ms)})')
    kv = [m for m in ms if 'Kavin' in m['body']][0]; nm = [m for m in ms if 'Nimal' in m['body']][0]
    check('வகுப்பு நேரங்கள்' in kv['body'] and 'சனி' in kv['body'] and '8.00 AM – 10.30 AM' in kv['body'], f"Tamil parent gets Tamil day names: {kv['body']}")
    check(nm['body'].startswith('Class times for Nimal: A/L Physics,') and 'Sat, Sun 8.00 AM - 10.30 AM' in nm['body'] and '–' not in nm['body'] and nm['sms_units'] == 1 if 'sms_units' in nm else nm['body'].startswith('Class times for Nimal: A/L Physics,') and 'Sat, Sun 8.00 AM - 10.30 AM' in nm['body'] and '–' not in nm['body'] and len(nm['params']) == 4, f"English parent gets the timetable: {nm['body']}")
    check(not any('No Consent' in m['body'] for m in ms), 'no timetable without consent')
    a.goto(cls_url + '/edit'); row = [i for i in range(a.locator('.slot').count()) if '10:30' in a.locator('.slot').nth(i).locator('input[type=time]').nth(1).input_value()][0]
    a.locator('.slot').nth(row).locator('input[type=time]').nth(0).fill('07:30')
    r = submit(a, a.get_by_role('button', name='Save changes')); check('new times will be sent to 2 parents' in r, f'changed times are sent to parents: {r}')
    ms = tt(); check(len(ms) == 2 and all(m['kind'] == 'timechange' for m in ms) and any('is now' in m['body'] and '7.30 AM - 10.30 AM' in m['body'] for m in ms) and any('இனி' in m['body'] and '7.30 AM – 10.30 AM' in m['body'] for m in ms), 'time change message')
    a.goto(cls_url + '/edit'); check(submit(a, a.get_by_role('button', name='Save changes')) == 'Saved' and tt() == [], 'saving without a change sends nothing')
    a.goto(cls_url); a.get_by_role('button', name='Remove Kavin').click(); a.wait_for_load_state('networkidle')
    a.goto(cls_url); a.select_option('select[name=student_id]', label='Kavin')
    check('class times will be sent to the parent' in submit(a, a.get_by_role('button', name='Enrol')), 'enrolling sends the class times to the parent')
    ms = tt(); check(len(ms) == 1 and 'Kavin' in ms[0]['body'], 'only the new student is messaged')
    a.goto(B + '/students'); a.get_by_role('link', name='Kavin').click(); a.wait_for_selector('.hero'); kid = a.url.split('?')[0]
    a.goto(kid + '/edit'); a.fill('[name=parent_email]', 'kavin.parent@example.com'); a.locator('.chanopt.email').click()
    check(submit(a, a.get_by_role('button', name='Save changes')) == 'Saved', 'parent set to WhatsApp and email')
    a.goto(cls_url); submit(a, a.get_by_role('button', name='Send class times to parents'))
    ms = [m for m in tt() if 'Kavin' in m['body']]
    check(sorted(m['channel'] for m in ms) == ['email', 'whatsapp'] and {m['recipient'] for m in ms} == {'+94771234567', 'kavin.parent@example.com'}, f"a parent with two ways gets the message on both: {[(m['channel'], m['recipient']) for m in ms]}")
    a.goto(B + '/students?q=No Consent'); check(a.locator('.prow .chans .chan').count() == 2, 'CSV import accepts "sms;email"')

    # Pages for review
    a.goto(B + '/students'); shot(a, 'students')
    a.goto(B + '/classes'); shot(a, 'classes'); a.goto(cls_url); shot(a, 'class')
    a.goto(B + '/fees'); shot(a, 'fees', False)
    rhref = a.locator('a[href^="/receipts/"]').first.get_attribute('href'); a.goto(B + rhref); shot(a, 'receipt')

    # Receipt branding: logo, tagline, address, contact number; PAID / PART PAID seal
    import zlib, struct
    def png(w=64, h=64):
        raw = b''.join(b'\x00' + bytes([15, 118, 110, 255]) * w for _ in range(h))
        ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
        return b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw)) + ch(b'IEND', b'')
    a.goto(B + '/settings'); a.set_input_files('[name=logo]', files=[{'name': 'logo.png', 'mimeType': 'image/png', 'buffer': b'not really an image'}])
    check('must be a PNG, JPG or WebP' in submit(a, a.get_by_role('button', name='Save', exact=True)), 'a fake image is refused')
    a.goto(B + '/settings'); a.set_input_files('[name=logo]', files=[{'name': 'logo.png', 'mimeType': 'image/png', 'buffer': png()}])
    check(a.locator('.logoprev img').count() == 1, 'logo preview before saving')
    a.fill('[name=tagline]', 'Excellence in Science since 2010'); a.fill('[name=address]', 'No. 12, Main Street, Trincomalee'); a.fill('[name=phone]', '026 222 1234')
    check(submit(a, a.get_by_role('button', name='Save', exact=True)) == 'Saved' and (a.locator('.logoprev img').get_attribute('src') or '').startswith('data:image/png;base64,'), 'logo, tagline and address saved')
    a.goto(B + rhref); rb = a.inner_text('.rbrand')
    check(a.locator('.rbrand img.rlogo').count() == 1 and 'Excellence in Science since 2010' in rb and 'No. 12, Main Street' in rb and '026 222 1234' in rb, 'receipt shows logo, name, tagline, address and contact number')
    seal = lambda: a.locator('.rbody svg.seal').get_attribute('aria-label')
    a.goto(B + '/fees?status=all'); hrefs = a.locator('a[href^="/receipts/"]').evaluate_all('e => e.map(x => x.getAttribute("href"))')
    labels = {}
    for h in hrefs: a.goto(B + h); labels[a.inner_text('.kv:nth-of-type(2)') if False else a.locator('.kv').nth(1).inner_text()] = (seal(), a.inner_text('.rleft'))
    nim = [v for k, v in labels.items() if 'Nimal' in k]; kav = [v for k, v in labels.items() if 'Kavin' in k]
    check(nim and nim[0][0] == 'PART PAID' and 'Balance due' in nim[0][1] and '1,500.50' in nim[0][1], f'part payment gets a PART PAID seal and the balance: {nim}')
    check(kav and kav[0][0] == 'PAID' and 'Paid in full' in kav[0][1], f'full payment gets a PAID seal: {kav}')
    a.goto(B + hrefs[0]); bx = a.locator('.rbody').bounding_box(); sx = a.locator('.rbody svg.seal').bounding_box()
    check(abs((sx['x'] + sx['width'] / 2) - (bx['x'] + bx['width'] / 2)) < 3 and abs((sx['y'] + sx['height'] / 2) - (bx['y'] + bx['height'] / 2)) < 3, 'the seal sits in the centre of the receipt')
    shot(a, 'receipt-branded')
    a.goto(B + '/settings'); a.locator('[name=remove_logo]').check(); submit(a, a.get_by_role('button', name='Save', exact=True))
    a.goto(B + rhref); check(a.locator('.rbrand img').count() == 0 and a.locator('.rbrand .logo').count() == 1, 'logo can be removed')

    # Isolation
    bp = signup('Other Institute', 'b@test.lk')
    bp.goto(B + '/students'); check('Kavin' not in bp.inner_text('main'), 'other institute sees no students')
    a.goto(B + '/students'); sid = a.get_by_role('link', name='Kavin').get_attribute('href')
    for path in [sid, sid + '/edit', cls_url.replace(B, ''), cls_url.replace(B, '') + '/edit', rhref]:
        r = bp.goto(B + path); check(r.status == 404 or 'Kavin' not in bp.inner_text('body') and 'Physics' not in bp.inner_text('main'), f'blocked for other institute: {path}')

    # Account menu and profile page
    a.goto(B + '/'); a.get_by_role('button', name='Account: Owner').click(); menu = a.locator('.udrop')
    check(menu.is_visible() and 'a@test.lk' in menu.inner_text() and 'Settings' in menu.inner_text() and 'Sign out' in menu.inner_text(), 'account menu opens with email, settings and sign out')
    a.wait_for_timeout(400); shot(a, 'user-menu', False); a.keyboard.press('Escape'); check(not menu.is_visible(), 'Escape closes the account menu')
    a.get_by_role('button', name='Account: Owner').click(); a.get_by_role('menuitem', name='My profile').click(); a.wait_for_url('**/profile')
    a.fill('[name=name]', 'Gowry Owner'); check(submit(a, a.get_by_role('button', name='Save changes')) == 'Profile saved' and 'GO' in a.inner_text('.ubtn'), 'profile name saved and shown in the menu')
    a.fill('[name=current]', 'wrong-pass-1'); a.fill('[name=password]', 'new-secret-2'); a.fill('[name=confirm]', 'new-secret-2')
    check('Current password is wrong' in submit(a, a.get_by_role('button', name='Change password')), 'wrong current password rejected')
    a.fill('[name=current]', 'secret-pass-1'); a.fill('[name=password]', 'new-secret-2'); a.fill('[name=confirm]', 'new-secret-2')
    check(submit(a, a.get_by_role('button', name='Change password')) == 'Password changed', 'password changed'); shot(a, 'profile')
    a.get_by_role('button', name='Account: Gowry Owner').click(); a.get_by_role('menuitem', name='Sign out').click(); a.wait_for_url('**/login')
    a.fill('[name=email]', 'a@test.lk'); a.fill('[name=password]', 'secret-pass-1'); a.click('main form button'); a.wait_for_selector('.note.err')
    a.fill('[name=email]', 'a@test.lk'); a.fill('[name=password]', 'new-secret-2'); a.click('main form button'); a.wait_for_url(B + '/')
    check(True, 'sign out from menu, old password refused, new password works')
    # Plans: trial limits, plan ending, activation
    a.goto(B + '/billing'); txt = a.inner_text('main')
    check('Trial' in txt and '3 / 30' in txt and '4 / 50' in txt, 'billing shows trial usage (students, SMS units)'); shot(a, 'billing')
    check('sent for the Institute plan' in submit(a, a.get_by_role('button', name='Choose Institute')) and 'Requested' in a.inner_text('.planhero'), 'owner can request a plan')
    check('institute' in plan('list'), 'admin list shows the request')
    bp.goto(B + '/settings'); bp.fill('#add-staff-name' if bp.locator('#add-staff-name').count() else 'form:has-text("Add staff") [name=name]', 'Helper')
    sf = bp.locator('form', has_text='Add staff').last; sf.locator('[name=email]').fill('helper@test.lk'); sf.locator('[name=password]').fill('helper-pass-1')
    check('1 login' in submit(bp, sf.get_by_role('button', name='Add staff')), 'trial allows only the owner login')
    rows = ''.join(f'Child {i},0770000{i:03d}\n' for i in range(31))
    bp.goto(B + '/students/import'); bp.set_input_files('[name=file]', files=[{'name': 's.csv', 'mimeType': 'text/csv', 'buffer': ('name,parent_phone\n' + rows).encode()}])
    r = submit(bp, bp.get_by_role('button', name='Import CSV')); check('Row 32' in r and 'up to 30 active students' in r, 'trial student limit enforced on import')
    bp.goto(B + '/students'); check(bp.locator('.prow').count() == 0, 'over-limit import adds nobody')
    check('trial ends 2020-01-01' in plan('trial', 'b@test.lk', '2020-01-01'), 'admin can end a trial')
    bp.goto(B + '/students'); check('/billing' in bp.url and 'trial has ended' in bp.inner_text('.lock-inline'), 'ended trial sends every page to Plan & billing'); shot(bp, 'locked', False)
    past = bp.context.new_page(); past.clock.install(time=datetime.datetime(2019, 1, 1, 9, 0)); past.goto(B + '/students')
    check(past.evaluate('new Date().getFullYear()') == 2019 and '/billing' in past.url, 'setting the device clock back does not reopen the app'); past.close()
    bp.goto(B + '/billing'); check(bp.locator('.lock').count() == 0 and 'Ended on' in bp.inner_text('.planhero'), 'billing page still open after the trial ends')
    bp.goto(B + '/profile'); bp.fill('[name=name]', 'Owner B'); check(submit(bp, bp.get_by_role('button', name='Save changes')) == 'Profile saved', 'profile still editable after the trial ends')
    st, body = api('queue'); check(st == 200, 'automation skips ended institutes without errors')
    check('Teacher plan active until' in plan('set', 'b@test.lk', 'teacher', '1'), 'admin activates a paid plan')
    bp.goto(B + '/students'); check(bp.url.split('?')[0].endswith('/students'), 'paid plan unlocks the app')
    bp.goto(B + '/students/new'); bp.fill('[name=name]', 'Secret Kid'); submit(bp, bp.get_by_role('button', name='Add student'))
    plan('trial', 'b@test.lk', '2020-01-01'); r = bp.request.get(B + '/students')
    check('/billing' in r.url and 'Secret Kid' not in r.text(), 'a locked page sends none of its data to the browser')
    plan('set', 'b@test.lk', 'teacher', '1')
    sql = "BEGIN; SET LOCAL ROLE tcm_app; SELECT set_config('app.institute_id', '1', true); UPDATE institute SET paid_until = '2099-01-01';"
    pr = subprocess.run(['psql', os.environ['DATABASE_URL'], '-v', 'ON_ERROR_STOP=1', '-c', sql], capture_output=True, text=True)
    check(pr.returncode != 0 and 'permission denied' in pr.stderr, "the app's database role cannot change plan dates")
    for i in range(6):
        ctx = br.new_context(extra_http_headers={'X-Forwarded-For': f'1.1.1.{i}, 10.0.0.5'}); lg = ctx.new_page(); lg.goto(B + '/login')
        lg.fill('[name=email]', 'b@test.lk'); lg.fill('[name=password]', 'wrong-pass-9'); lg.click('main form button'); lg.wait_for_selector('.note.err'); last = lg.inner_text('.note.err'); ctx.close()
    check('Too many attempts' in last, 'faked forwarding addresses do not bypass the login limit')
    signup('Third Institute', 'c@test.lk')
    sp = br.new_page(); sp.goto(B + '/signup'); sp.fill('[name=institute]', 'Fourth'); sp.fill('[name=name]', 'X'); sp.fill('[name=email]', 'd@test.lk'); sp.fill('[name=password]', 'secret-pass-1')
    sp.click('main button'); sp.wait_for_selector('.note.err'); check('Too many new accounts' in sp.inner_text('.note.err'), 'repeated free-trial sign-ups are limited'); sp.close()
    bp.goto(B + '/billing'); check('Active until' in bp.inner_text('.planhero') and 'Teacher' in bp.inner_text('.planhero'), 'billing shows the paid plan')
    a.goto(B + '/'); shot(a, 'dashboard', False); check('3,500.50' in a.inner_text('main'), 'dashboard totals')
    a.goto(B + '/reports'); check('3,500.50' in a.inner_text('main'), 'reports'); shot(a, 'reports')

    # Phone layout, every page, in Tamil
    a.set_viewport_size({'width': 390, 'height': 820}); a.goto(B + '/students?add=1'); a.locator('dialog.dlg').wait_for(state='visible'); a.wait_for_timeout(400); shot(a, 'm-student-modal', False); check(a.evaluate("(() => { const b = document.querySelector('dialog.dlg .dlg-body'); return b.scrollHeight <= b.clientHeight + 1; })()"), 'popup fits without scrolling (phone)'); a.goto(B + '/students'); a.locator('.ubtn').click(); a.get_by_role('menuitem', name='தமிழ்').click(); a.wait_for_selector('html[lang=ta]', state='attached')
    for path in ['/', '/students', sid, sid + '/edit', '/students/new', '/students/import', '/classes', cls_url.replace(B, ''), '/classes/new', '/attendance', f'/attendance?class={cls_url.rsplit("/", 1)[1]}', '/fees', '/reminders', '/reports', '/settings', '/profile', '/billing', rhref]:
        a.goto(B + path); wide = a.evaluate(OVERFLOW); check(not wide, f'no sideways overflow on phone: {path} {wide}')
    a.goto(B + '/fees'); check('கட்டணங்கள்' in a.inner_text('h1'), 'Tamil interface'); shot(a, 'm-fees'); a.locator('.ubtn').click(); a.wait_for_selector('.udrop'); a.wait_for_timeout(400); shot(a, 'm-user-menu', False); a.keyboard.press('Escape')
    a.goto(B + f'/attendance?class={cls_url.rsplit("/", 1)[1]}'); shot(a, 'm-attendance')
    a.goto(B + '/classes'); shot(a, 'm-classes'); a.goto(B + '/reminders'); shot(a, 'm-reminders'); a.goto(B + sid + '/edit'); shot(a, 'm-student-edit')

    # ---------- Platform admin ----------
    def boot(**env): return subprocess.run(['node', 'scripts/migrate.mjs'], capture_output=True, text=True, cwd=ROOT, env={**os.environ, **env})
    r = boot(ADMIN_EMAIL='Boot@Platform.lk', ADMIN_PASSWORD='boot-pass-123', ADMIN_NAME='Boot Admin')
    check(r.returncode == 0 and 'Admin account created: boot@platform.lk' in r.stdout, 'start-up creates the admin from ADMIN_EMAIL / ADMIN_PASSWORD')
    r = boot(ADMIN_EMAIL='boot@platform.lk', ADMIN_PASSWORD='boot-pass-123'); check('unchanged' in r.stdout, 'restart with the same password changes nothing')
    r = boot(ADMIN_EMAIL='boot@platform.lk', ADMIN_PASSWORD='short'); check(r.returncode == 0 and 'at least 10 characters' in r.stderr and 'Database ready' in r.stdout, 'a too-short password is refused without stopping start-up')
    r = boot(ADMIN_EMAIL='boot@platform.lk', ADMIN_PASSWORD='boot-pass-456'); check('Admin account updated' in r.stdout, 'a new ADMIN_PASSWORD resets the admin password')
    bt = br.new_page(); bt.goto(B + '/admin/login'); bt.fill('[name=email]', 'boot@platform.lk'); bt.fill('[name=password]', 'boot-pass-123'); bt.click('main form button'); bt.wait_for_selector('.note.err')
    bt.fill('[name=email]', 'boot@platform.lk'); bt.fill('[name=password]', 'boot-pass-456'); bt.click('main form button'); bt.wait_for_url(B + '/admin')
    check('Boot Admin' in bt.inner_text('.abar'), 'old password refused, new one signs in'); bt.close()
    out = subprocess.run(['node', 'scripts/admin.mjs', 'create', 'admin@platform.lk', 'Platform Admin'], capture_output=True, text=True, cwd=ROOT, env={**os.environ, 'ADMIN_PASSWORD': 'admin-pass-123'}).stdout
    check('ready' in out, 'admin account created with the script')
    ad = br.new_context(viewport={'width': 1280, 'height': 860}).new_page()
    ad.goto(B + '/admin/clients'); check('/admin/login' in ad.url, 'admin area needs an admin login')
    a.goto(B + '/admin'); check('/admin/login' in a.url, 'a client login cannot open the admin area')
    ad.fill('[name=email]', 'admin@platform.lk'); ad.fill('[name=password]', 'wrong-pass-000'); ad.click('main form button'); ad.wait_for_selector('.note.err')
    ad.fill('[name=email]', 'admin@platform.lk'); ad.fill('[name=password]', 'admin-pass-123'); ad.click('main form button'); ad.wait_for_url(B + '/admin')
    ad.goto(B + '/students'); check('/login' in ad.url and '/admin' not in ad.url, 'an admin login cannot open a client app')
    ad.goto(B + '/admin'); k = ad.inner_text('.kpis')
    check('Clients\n3' in k and 'LKR 2,500.00' in k and 'Plan requests\n1' in k, 'dashboard counts clients, revenue and requests'); shot(ad, 'admin-dashboard', False)
    ad.goto(B + '/admin/clients?f=requested'); check(ad.locator('.prow').count() == 1 and 'Trinco Science Academy' in ad.inner_text('.plist'), 'client filter: plan requests')
    shot(ad, 'admin-clients', False)
    ad.locator('.prow').first.click(); ad.wait_for_selector('.hero'); cl = ad.url
    ad.select_option('[name=plan]', 'institute'); ad.fill('[name=months]', '12'); ad.fill('[name=amount]', '45000'); ad.fill('[name=reference]', 'SLIP-1')
    check('Institute plan active until' in submit(ad, ad.get_by_role('button', name='Activate plan')), 'admin activates a plan and records the payment')
    check('45,000.00' in ad.inner_text('main') and 'Plan activated' in ad.inner_text('main'), 'payment and activity shown on the client page'); shot(ad, 'admin-client')
    a.goto(B + '/billing'); check('Institute' in a.inner_text('.planhero') and a.locator('.planbar').count() == 0, 'client sees the activated plan, no trial banner')
    ad.goto(B + '/admin/clients?q=Other'); ad.locator('.prow').first.click(); ad.wait_for_selector('.hero')
    ad.fill('[name=reason]', 'Unpaid'); check('Account paused' in submit(ad, ad.get_by_role('button', name='Pause account')), 'admin pauses an account')
    bp.goto(B + '/students'); check('/billing' in bp.url and 'paused' in bp.inner_text('main'), 'paused client is locked and told to contact support')
    submit(ad, ad.get_by_role('button', name='Resume account')); bp.goto(B + '/students'); check(bp.url.split('?')[0].endswith('/students'), 'resumed client can work again')
    ad.on('dialog', lambda d: d.accept()); ad.locator('.roster li', has_text='b@test.lk').get_by_role('button', name='Reset password').click(); ad.wait_for_selector('.temppw code')
    temp = ad.inner_text('.temppw code').strip(); lc = br.new_context(extra_http_headers={'X-Forwarded-For': 'x, 8.8.8.8'}).new_page(); lc.goto(B + '/login')
    lc.fill('[name=email]', 'b@test.lk'); lc.fill('[name=password]', temp); lc.click('main form button'); lc.wait_for_url(B + '/')
    check(len(temp) >= 10, 'password reset gives a temporary password that works'); lc.context.close()
    ad.fill('[name=note]', 'Pays on the 5th'); check(submit(ad, ad.get_by_role('button', name='Save note')) == 'Note saved', 'private note saved')
    ad.goto(B + '/admin/automation'); check('Automate Workflow is connected' in ad.inner_text('.conn'), 'automation page shows the n8n connection')
    check('reminders queued for' in submit(ad, ad.get_by_role('button', name='Queue due reminders now')), 'admin can queue reminders for all clients'); shot(ad, 'admin-automation')
    ad.goto(B + '/admin/settings'); ad.select_option('[name=signup_mode]', 'invite'); ad.fill('[name=invite_code]', 'PILOT2027'); ad.fill('[name=trial_days]', '21')
    ad.fill('[name=support_contact]', 'WhatsApp 077 000 0000'); ad.fill('[name=announcement]', 'Maintenance on Sunday 6am-7am')
    check(submit(ad, ad.get_by_role('button', name='Save settings')) == 'Settings saved', 'platform settings saved'); shot(ad, 'admin-settings')
    a.goto(B + '/'); check('Maintenance on Sunday' in a.inner_text('.announce'), 'announcement appears in every client app')
    sg = br.new_context(extra_http_headers={'X-Forwarded-For': 'x, 7.7.7.7'}).new_page(); sg.goto(B + '/signup')
    sg.fill('[name=institute]', 'Invited Academy'); sg.fill('[name=name]', 'Inv'); sg.fill('[name=email]', 'inv@test.lk'); sg.fill('[name=password]', 'secret-pass-1'); sg.fill('[name=invite]', 'WRONG')
    sg.click('main form button'); sg.wait_for_selector('.note.err'); check('invite code' in sg.inner_text('.note.err'), 'invite-only sign-up refuses a wrong code')
    sg.fill('[name=institute]', 'Invited Academy'); sg.fill('[name=name]', 'Inv'); sg.fill('[name=email]', 'inv@test.lk'); sg.fill('[name=password]', 'secret-pass-1'); sg.fill('[name=invite]', 'pilot2027')
    sg.click('main form button'); sg.wait_for_url(B + '/'); check('21 days left' in sg.inner_text('.planbar:not(.announce)'), 'invite code works and the trial length setting applies'); sg.context.close()
    ad.goto(B + '/admin/settings'); ad.fill('form:has-text("Add admin") [name=name]', 'Helper Admin'); ad.fill('form:has-text("Add admin") [name=email]', 'helper@platform.lk'); ad.fill('form:has-text("Add admin") [name=password]', 'helper-pass-123')
    check(submit(ad, ad.get_by_role('button', name='Add admin')) == 'Admin added', 'admin can add another admin')
    check(submit(ad, ad.locator('.roster li', has_text='helper@platform.lk').get_by_role('button', name='Disable')) == 'Saved', 'admin can disable another admin')
    # ---------- Plan request -> payment details -> slip (n8n) -> verify -> activate ----------
    def slip(*args): return subprocess.run(['node', 'tests/slip.mjs', *args], capture_output=True, text=True, cwd=ROOT, env={**os.environ, 'N8N_DB_PASSWORD': 'n8n-slips-password-123'}).stdout.strip()
    ad.goto(B + '/admin/settings'); ad.fill('[name=bank_details]', 'Bank of Ceylon, Trincomalee\nAccount name: Tuition Manager\nAccount number: 0001234567')
    ad.fill('[name=slip_upload_url]', 'https://n8n.example.com/form/tcm-payment-slip'); ad.fill('[name=n8n_notify_url]', 'http://127.0.0.1:3199/hook')
    check(submit(ad, ad.get_by_role('button', name='Save settings')) == 'Settings saved', 'payment settings saved (bank details, upload form, notify webhook)')
    bp.goto(B + '/billing'); card = bp.locator('.plan', has_text='Institute'); card.locator('[name=months]').select_option('12')
    msg = submit(bp, card.get_by_role('button', name='Choose Institute')); code = re.search(r'TCM-[A-Z0-9]{6}', msg).group(0)
    check('LKR 45,000.00' in bp.inner_text('.reqcard') and code in bp.inner_text('.reqcard'), f'client request gets a code ({code}) and the yearly price (10 months)'); shot(bp, 'billing-request')
    pub = br.new_page(); pub.goto(B + '/pay/' + code.lower())
    check('LKR 45,000.00' in pub.inner_text('main') and 'Account number: 0001234567' in pub.inner_text('main') and f'?code={code}' in pub.get_by_role('link', name='Upload payment slip').get_attribute('href'), 'public pay page shows amount, bank details and the upload link with the code')
    shot(pub, 'pay-page'); check(pub.goto(B + '/pay/TCM-NOPE99').status == 404, 'unknown codes are not found'); pub.close()
    ad.goto(B + '/admin/payments?f=new'); ad.locator('.prow', has_text=code).click(); ad.wait_for_selector('.hero')
    ad.fill('[name=phone]', '077 123 4567'); ad.locator('[name=channels][value=whatsapp]').check()
    check('sent by email and whatsapp' in submit(ad, ad.get_by_role('button', name='Send with n8n')), 'admin sends payment details through n8n')
    h = HOOK[-1]; check(h['auth'] == 'Bearer ' + KEY and h['code'] == code and h['email'] == 'b@test.lk' and h['phone'] == '94771234567' and 'LKR 45,000.00' in h['text'] and '/pay/' + code in h['text'] and '0001234567' in h['text'], 'n8n receives the message with plan, amount, code, bank details and pay link')
    check('n8n database login ready' in boot(N8N_DB_PASSWORD='n8n-slips-password-123').stdout, 'N8N_DB_PASSWORD enables the restricted n8n login')
    r = json.loads(slip(code.lower(), 'drive-file-1', '4500000', 'B Owner', datetime.date.today().isoformat(), 'FT2026123', 'BOC')); check(r and r[0]['request_id'], 'n8n slip query (as n8n_slips) records the slip against the request')
    check(slip(code, 'drive-file-1', '4500000', 'B Owner', '', '', '') == '[]', 'the same Drive file is never recorded twice')
    r = json.loads(slip('TCM-ZZZZZZ', 'drive-file-2', '450000', 'Someone', '', 'FT9', 'HNB')); check(r and r[0]['request_id'] is None, 'a slip with an unknown code is kept as unmatched')
    check(slip('probe', 'SELECT * FROM institute').startswith('ERROR') and slip('probe', 'SELECT * FROM student').startswith('ERROR') and slip('probe', 'UPDATE institute SET suspended=false').startswith('ERROR'), 'the n8n login cannot read or change anything else')
    ad.goto(B + '/admin/payments'); ad.locator('.prow', has_text=code).click(); ad.wait_for_selector('.slip')
    t = ad.inner_text('main'); check('B Owner' in t and 'amount matches' in t and 'FT2026123' in t and 'Slip received' in t, 'admin sees the slip details and the amount check'); shot(ad, 'admin-payment')
    n = len(HOOK); r = submit(ad, ad.get_by_role('button', name='Approve and activate'))
    check('Approved' in r and 'Institute plan until' in r and 'client was notified' in r and len(HOOK) == n + 1 and 'now active until' in HOOK[-1]['text'], 'approve activates the plan and notifies the client')
    bp.goto(B + '/billing'); check('Institute' in bp.inner_text('.planhero') and 'Active until' in bp.inner_text('.planhero') and bp.locator('.reqcard').count() == 0, 'client is on the new plan')
    ad.goto(B + '/admin/clients?q=Other'); ad.locator('.prow').first.click(); ad.wait_for_selector('.hero'); check('45,000.00' in ad.inner_text('main') and code in ad.inner_text('main'), 'payment and request appear on the client page')
    bp.goto(B + '/billing'); card = bp.locator('.plan', has_text='Centre'); code2 = re.search(r'TCM-[A-Z0-9]{6}', submit(bp, card.get_by_role('button', name='Choose Centre'))).group(0)
    ad.goto(B + '/admin/payments?f=unmatched'); ad.fill('[name=code]', code2); check(f'Slip linked to {code2}' in submit(ad, ad.get_by_role('button', name='Link to request')), 'admin links an unmatched slip to a request')
    check('less than expected' in ad.inner_text('main'), 'amount mismatch is flagged')
    ad.fill('[name=reason]', 'Amount does not match the Centre plan'); check('Rejected' in submit(ad, ad.get_by_role('button', name='Reject payment')) and 'could not confirm' in HOOK[-1]['text'], 'admin rejects with a reason and the client is told')
    bp.goto(B + '/billing'); check('Amount does not match' in bp.inner_text('.reqcard'), 'client sees why the payment was rejected')
    rq = ad.url.split('?')[0]
    ad.fill('[name=confirm]', 'TCM-WRONG1')
    check(f'Type {code2} to confirm' in submit(ad, ad.get_by_role('button', name='Delete request')), 'delete needs the request code typed')
    loose = ad.goto(B + '/admin/payments?f=unmatched') and ad.locator('.slips li').count()
    ad.goto(rq); ad.fill('[name=confirm]', code2.lower())
    r = submit(ad, ad.get_by_role('button', name='Delete request'))
    check(f'Request {code2} deleted' in r and 'moved to Unmatched' in r and '/admin/payments' in ad.url, 'admin deletes a request')
    ad.goto(B + '/admin/payments?f=unmatched'); check(ad.locator('.slips li').count() == loose + 1, 'its slip is kept as unmatched')
    check(ad.goto(rq).status == 404, 'deleted request is gone')
    bp.goto(B + '/billing'); check(bp.locator('.reqcard').count() == 0 and code2 not in bp.inner_text('main'), 'client no longer sees the deleted request')
    ad.goto(B + '/admin/payments?f=approved'); ad.locator('.prow', has_text=code).click(); ad.wait_for_selector('.hero')
    check(ad.locator('[name=confirm]').count() == 0 and 'cannot be deleted' in ad.inner_text('main'), 'approved requests cannot be deleted')
    ad.set_viewport_size({'width': 390, 'height': 820})
    for path in ['/admin', '/admin/clients', cl.replace(B, ''), '/admin/automation', '/admin/settings', '/admin/payments', '/admin/payments?f=closed', '/admin/payments?f=approved', '/pay/' + code]:
        ad.goto(B + path); wide = ad.evaluate(OVERFLOW); check(not wide, f'admin page fits a phone: {path} {wide}')
    ad.goto(B + '/admin'); shot(ad, 'm-admin', False)
    ad.locator('.aright button').click(); ad.wait_for_url('**/admin/login'); check(True, 'admin signs out')
    anon = br.new_page(); anon.goto(B + '/students/new'); check('/login' in anon.url, 'signed-out visitors redirected')
    br.close()
print('ALL PASSED')
