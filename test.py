from playwright.sync_api import sync_playwright
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 p=b.new_page(viewport={'width':375,'height':812},permissions=['clipboard-read','clipboard-write'])
 p.set_default_timeout(2500)
 p.on('pageerror',lambda e:print(e))
 p.goto('http://127.0.0.1:8347')
 c=p.click;f=p.fill
 pw='sample-password'
 f('#pw',pw);f('#again',pw);c('#open')
 for i in range(2):
  c('#add');f('#name','테스트'+str(i));f('#phone','01000000001');c('#save');c('#n0')
 c('#n2');f('#account','000-000');f('#owner','공장');f('#bank','예시은행');c('#save')
 c('#n2')
 with p.expect_download() as dl:c('#download')
 path=dl.value.path()
 assert '테스트' not in path.read_text()
 p.reload();f('#pw','bad');c('#open');p.wait_for_selector('[role=status]')
 f('#pw',pw);c('#open');c('#n2');c('summary');p.set_input_files('#file',path);f('#backupPw',pw)
 p.on('dialog',lambda d:d.accept())
 with p.expect_navigation():c('#restore')
 f('#pw',pw);c('#open')
 f('#a0','0');c('#review');assert '0원' in p.inner_text('[role=status]')
 f('#a0','25000');assert p.input_value('#a1')=='';f('#a1','12000');c('#include');c('#review')
 p.evaluate("window.launches = []; window.launchShortcut = url => window.launches.push(url); true")
 p.evaluate("window.write = navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText = async()=>{throw Error()}; true")
 c('#copy')
 p.wait_for_selector('#copy:enabled')
 assert not p.locator('#run').count()
 assert p.evaluate("launches.length")==0
 p.evaluate("navigator.clipboard.writeText = window.write; true")
 c('#copy')
 p.wait_for_selector('#run',state='attached')
 assert p.evaluate('launches')==['shortcuts://run-shortcut?name=1FStudio&input=clipboard']
 rows=p.evaluate('async()=>JSON.parse(await navigator.clipboard.readText()).recipients')
 assert len(rows)==2 and '25,000원' in rows[0]['message'] and '12,000원' in rows[1]['message'] and rows[1]['phone'].endswith('1') and '예시은행' in rows[0]['message']
 assert p.evaluate('document.documentElement.scrollWidth<=375')
 assert rows[0]['phone']==rows[1]['phone']=='01000000001'
 assert all(row['message'].startswith('[테스트] 테스트'+str(i)) for i,row in enumerate(rows))
 assert p.locator('.card em').all_text_contents()==['25,000원','12,000원']
 assert '37,000원' in p.inner_text('.summary')
 assert p.get_attribute('#run','href')=='shortcuts://run-shortcut?name=1FStudio&input=clipboard'
 p.evaluate("navigator.serviceWorker.ready.then(()=>true)")
 p.context.set_offline(True)
 p.reload()
 p.wait_for_selector('#pw')
 assert p.locator('#again').count()==0
 print('PASS')
