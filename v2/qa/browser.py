"""Run against the built V2 preview. No requests are forwarded outside localhost."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = "http://127.0.0.1:4180/mirine-namashashin/v2/"
user = dict(id="00000000-0000-4000-8000-000000000001",email="fixture@example.org",user_metadata={})
photo = dict(id="p",catalog_code="mirine-000-0",photo_assets=[])
sample = Path("public/pilot/0-original.webp")
favorites, tickets, reviews, errors, uploads = [], [], [], [], []
admin = False
patches=[]
actions=[]
undos=[]

def mock(route):
    req = route.request
    url = req.url
    if url.startswith("http://127.0.0.1:4180/"):
        return route.continue_()
    if req.method=="HEAD":
        return route.fulfill(headers={"Content-Range":"0-0/17","Access-Control-Expose-Headers":"Content-Range"})
    data = []
    if "api.github.com/repos/" in url:
        data={"workflow_runs":[dict(status="completed",conclusion="failure",updated_at="2026-12-10T00:00:00Z")]}
    elif "/mirine_backup_health?" in url:
        data=[]
    elif "/auth/v1/signup" in url:
        data = user
    elif "/auth/v1/token" in url:
        data = dict(user=user,access_token="fixture",token_type="bearer",refresh_token="fixture",expires_in=3600)
    elif "/auth/v1/user" in url:
        data = user
    elif "/user_roles?" in url:
        data = [dict(role="admin" if admin else "member")]
    elif "/rpc/mirine_activity" in url:
        data=[dict(kind="series",stamp="2026-12-29T09:00:00Z",actor=user["id"],operator_name="Admin <img>",
                   operation="edit",subject="00000000-0000-4000-8000-000000000005",rev=4,caption="ダリア",can_undo=not undos,
                   info=dict(old_title="Before",new_title="After",old_date="2026-12-10",new_date="2026-12-11",
                             old_state="published",new_state="published"))]
    elif "/rpc/mirine_undo_series" in url:
        undos.append(req.post_data_json)
        data=5
    elif "/rpc/mirine_contributors" in url:
        data=[dict(id="12345678-0000-4000-8000-000000000002",display_name="Fan <b>test</b>",kind="member",
            created_at="2026-12-12T00:00:00Z",rev=len(actions),deadline="2027-01-01T00:00:00Z" if len(actions)==1 else None,
            stats=dict(total=1,approved=1),recent=[dict(slot="0-0",credit="Example",status="approved",created_at="2026-12-20")])]
    elif "/rpc/mirine_set_pause" in url:
        actions.append(req.post_data_json)
        data=len(actions)
    elif "/rpc/mirine_manage_list" in url:
        data=[dict(idx=0,label="ダリア",released="2026-12-19",quantity=3,rev=0)]
    elif "/rpc/mirine_manage_series" in url:
        change=req.post_data_json
        patches.append(dict(i=change["idx"],name=change["label"],date=change["released"],hidden=False))
        data=1
    elif "/rpc/mirine_catalog_changes" in url:
        data=patches
    elif "/rpc/is_admin" in url:
        data = admin
    elif "/photos?" in url and "crop_pct" in url:
        import hashlib
        asset=dict(variant="original",storage_bucket="mirine-pilot",object_path="0-original.webp",crop_pct=None,
                   width=None,height=None,sha256=hashlib.sha256(sample.read_bytes()).hexdigest(),byte_size=sample.stat().st_size)
        return route.fulfill(json=[dict(member_id="mirine",catalog_code="mirine-000-"+str(i),photo_assets=[asset]) for i in range(2)],
                             headers={"Content-Range":"0-1/2","Access-Control-Expose-Headers":"Content-Range"})
    elif "/photos?" in url:
        data = [photo]
    elif "/favorites?" in url:
        if req.method=="POST":
            favorites.extend(req.post_data_json)
        data = favorites
    elif "/storage/v1/object/" in url:
        if req.method=="GET":
            return route.fulfill(path=sample,content_type="image/webp")
        uploads.append(url)
        data = {"Key":"test.webp"}
    elif "/rpc/mirine_submit" in url:
        form = req.post_data_json
        data = "00000000-0000-4000-8000-000000000002"
        tickets.append(dict(id=data,asset_path=form["path"],status="pending",created_at="2026-12-29",
                            payload=dict(key=f"{form['idx']}-{form['pos']}",credit=form["credit"],description=form["description"])))
    elif "/submissions?" in url:
        data = tickets
    elif "/rpc/mirine_review" in url:
        reviews.append(req.post_data_json)
        tickets.clear()
    route.fulfill(json=data)

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page=browser.new_page(viewport={"width":390,"height":850},service_workers="block")
    page.route("**/*",mock)
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.set_default_timeout(15000)
    L=page.locator
    page.goto(base+"?lang=zh-CN&member=mirine")
    L("#account").first.click()
    L("[data-mode=signup]").click()
    for action in ("signup","login"):
        L("[name=email]").fill(user["email"])
        L("[name=password]").fill("fixture-only")
        L("#cloudProfile [type=submit]").click()
        if action=="signup":
            expect(L("#cloudProfile p[role=status]")).to_contain_text("验证邮件")
    expect(L("#account").first).to_have_text("我的账号")
    L("#q").fill("增田 ダリア ２０２６年１２月")
    expect(L('#gallery [data-open="0"]').first).to_be_visible()
    L('#gallery [data-like="0"]').click()
    expect(L('#gallery [data-like="0"]')).to_have_attribute("aria-pressed","true")
    assert favorites[0]["user_id"]==user["id"]
    page.reload()
    expect(L('#gallery [data-like="0"]')).to_have_attribute("aria-pressed","true")
    print("PASS auth, search and favorite after reload",flush=True)
    L("#contribute").click()
    hub=L("#communityBox")
    assert not hub.get_by_text("审核台",exact=True).count()
    hub.locator("input[type=radio]").first.check()
    hub.locator("[name=credit]").fill("Fixture <b>test</b>")
    hub.locator("input[type=checkbox]").check()
    file=hub.locator("input[type=file]")
    file.set_input_files(dict(name="sample.txt",mimeType="text/plain",buffer=b"test"))
    hub.locator("form button").click()
    expect(hub.locator("[role=status]")).to_contain_text("15 MB")
    assert not uploads
    file.set_input_files(sample)
    hub.locator("form button").click()
    expect(hub.locator("header b")).to_have_text("已提交审核")
    assert len(uploads)==1 and len(tickets)==1
    print("PASS upload validation and submission",flush=True)
    admin=True
    page.set_viewport_size({"width":1366,"height":900})
    page.reload()
    L("#review").wait_for()
    L("#account").first.click()
    L(".role summary").first.click()
    expect(L(".metrics strong")).to_have_count(6)
    expect(L(".metrics strong").first).to_have_text("17")
    expect(L(".monitor summary")).to_contain_text("需关注")
    L(".monitor summary").click()
    expect(L(".monitor article")).to_have_count(10)
    expect(L(".monitor")).to_contain_text("存在失败")
    expect(L(".monitor")).to_contain_text("暂无备份记录")
    L(".monitor summary").click()
    print("PASS admin alert, ten monitored tasks and missing backup state")
    L(".ops button").first.click()
    expect(hub.locator("article")).to_contain_text("Fixture <b>test</b>")
    assert not hub.locator("article b").count()
    hub.get_by_text("查看并审核",exact=True).click()
    hub.get_by_text("要求修改",exact=True).click()
    expect(hub.locator("[role=status]")).to_contain_text("请填写审核意见")
    hub.locator("textarea").fill("Fixture")
    hub.get_by_text("要求修改",exact=True).click()
    expect(hub.locator("main")).to_contain_text("暂无记录")
    assert reviews[0]["decision"]=="needs_changes"
    page.keyboard.press("Escape")
    for lang,title in [("ja","マイアカウント"),("zh-TW","我的帳號"),("zh-CN","我的账号")]:
        L(".langChoice:visible").first.select_option(lang)
        L("#account").first.click()
        expect(L("#cloudProfile h2")).to_have_text(title)
        page.set_viewport_size({"width":375,"height":812})
        L(".role summary").first.click()
        expect(L(".ops button")).to_have_count(8)
        expect(L(".ops button").first).to_have_text({"ja":"審査","zh-TW":"審核台","zh-CN":"审核台"}[lang])
        assert L("#cloudProfile").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        if lang=="zh-CN":
            L(".gap summary").first.click()
            L(".gap button").first.click()
            expect(hub.locator("input[type=radio]")).to_have_count(1)
        page.keyboard.press("Escape")
    L("#account").first.click()
    L(".ops button").nth(4).click()
    expect(hub.locator(".photoCheck")).to_have_count(2)
    expect(hub.locator(".photoCheck canvas")).to_have_count(0)
    hub.get_by_text("检查本页原图 · 2").click()
    expect(hub.locator(".photoCheck canvas")).to_have_count(2)
    expect(hub.locator(".photoCheck small").first).to_contain_text("272 × 384")
    assert hub.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    hub.get_by_text("提交替换图").first.click()
    expect(hub.locator("input[type=radio]")).to_have_count(1)
    page.keyboard.press("Escape")
    L("#account").first.click()
    print("PASS duplicate review, mobile size, on-demand integrity and targeted replacement")
    L(".ops button").nth(5).click()
    for i,days in enumerate([7,0]):
        row=hub.locator(".personRow")
        expect(row.locator("summary").first).to_contain_text("Fan <b>test</b>")
        assert row.locator("summary b").count()==0
        row.locator("summary").first.click()
        row.locator("summary").last.click()
        if days:row.locator("select").select_option("7")
        row.locator("textarea").fill("Test action")
        assert hub.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        page.once("dialog",lambda d:d.accept())
        row.locator("button").click()
        expect(hub.locator("main>p")).to_contain_text("✓")
        assert actions[i]["expected"]==i and actions[i]["days"]==days
    page.keyboard.press("Escape")
    L("#account").first.click()
    print("PASS mobile contributor pause and restoration")
    L(".ops button").nth(6).click()
    audit=hub.locator(".auditRow")
    audit.locator("summary").click()
    expect(audit).to_contain_text("Before")
    expect(audit).to_contain_text("After")
    assert not audit.locator("img").count()
    assert hub.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    audit.locator("textarea").fill("Restore fixture")
    page.once("dialog",lambda d:d.dismiss())
    audit.locator("button").click()
    assert not undos
    page.once("dialog",lambda d:d.accept())
    audit.locator("button").click()
    expect(hub.locator("main>p")).to_contain_text("已保存")
    assert len(undos)==1 and undos[0]["expected"]==4 and "old_title" not in undos[0]
    page.keyboard.press("Escape")
    L("#account").first.click()
    print("PASS audit preview, cancel and confirmation on mobile")
    L(".ops button").last.click()
    hub.locator(".seriesEdit summary").first.click()
    hub.locator(".seriesEdit input").first.fill("Revised")
    page.once("dialog",lambda d:d.accept())
    hub.get_by_text("保存修正",exact=True).click()
    hub.get_by_text("刷新图鉴",exact=True).click()
    expect(L('#gallery [data-open="0"]').first).to_contain_text("Revised")
    print("PASS mobile editor and updated static catalog")
    assert not errors,errors
    print("PASS review, plain-text attribution and language switching")
    browser.close()
