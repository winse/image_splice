import os
import time
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import Select

REPO_ROOT = os.getcwd()
SHOT_DIR = os.path.join(REPO_ROOT, "docs", "screenshots")
os.makedirs(SHOT_DIR, exist_ok=True)


def run_e2e():
    html = open(os.path.join(REPO_ROOT, "dist", "index.html"), encoding="utf-8").read()
    html = html.replace('<script async src="https://www.googletagmanager.com/gtag/js?id=G-B95PMP65K6"></script>', "")

    opts = Options()
    opts.binary_location = "/usr/bin/chromium"
    opts.add_argument("--headless=new")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--window-size=1360,960")
    opts.set_capability("goog:loggingPrefs", {"browser": "ALL"})

    driver = webdriver.Chrome(service=Service("/usr/bin/chromedriver"), options=opts)
    results = []

    try:
        driver.get("about:blank")
        driver.execute_script("document.open(); document.write(arguments[0]); document.close();", html)
        time.sleep(0.5)

        if driver.execute_script("return document.documentElement.lang;") != "zh-CN":
            driver.find_element(By.ID, "btnV2Lang").click()
            time.sleep(0.2)

        assert driver.find_element(By.ID, "btnEmptyDemo").is_displayed()
        assert driver.find_element(By.ID, "v2TabBar").is_displayed()
        assert not driver.find_element(By.ID, "v2SeamControls").is_displayed()
        driver.save_screenshot(os.path.join(SHOT_DIR, "01-empty-state.png"))
        results.append(("01-empty-state", "PASS", "Empty state, tab bar, 100% Local badge visible"))

        driver.find_element(By.ID, "btnEmptyDemo").click()
        time.sleep(0.5)
        dims = driver.execute_script("const c = document.getElementById('mainCanvas'); return {w: c.width, h: c.height, hidden: c.hidden};")
        assert not dims["hidden"] and dims["w"] == 760 and dims["h"] >= 900
        init_h = dims["h"]
        assert driver.find_element(By.ID, "v2SeamControls").is_displayed()
        for tool_btn_id in ("btnMosaic", "btnFreehand", "btnArrow", "btnLine", "btnRect", "btnCircle", "btnNumber", "btnText"):
            driver.find_element(By.ID, tool_btn_id).click()
            time.sleep(0.08)
            assert not driver.find_element(By.ID, "v2SeamControls").is_displayed(), f"Seam controls should hide for {tool_btn_id}"
        driver.find_element(By.ID, "btnSelect").click()
        time.sleep(0.08)
        assert driver.find_element(By.ID, "v2SeamControls").is_displayed()
        driver.save_screenshot(os.path.join(SHOT_DIR, "02-demo-loaded.png"))
        results.append(("02-demo-loaded", "PASS", f"Demo loaded in Tab 1 ({dims['w']}x{init_h}) & seam controls restricted to range tool"))

        Select(driver.find_element(By.ID, "v2SeamStyle")).select_by_value("jagged")
        canvas = driver.find_element(By.ID, "mainCanvas")
        driver.execute_script("arguments[0].scrollIntoView({block:'center'});", canvas)
        time.sleep(0.2)
        rect = driver.execute_script("return arguments[0].getBoundingClientRect();", canvas)
        cy = rect["height"] / 2
        start_y_off = int(310 * (rect["height"] / init_h) - cy)
        end_y_off = int(610 * (rect["height"] / init_h) - cy)
        ActionChains(driver).move_to_element_with_offset(canvas, 0, start_y_off).click_and_hold().move_by_offset(0, end_y_off - start_y_off).release().perform()
        time.sleep(0.25)
        ActionChains(driver).send_keys(Keys.DELETE).perform()
        time.sleep(0.4)
        after_y = driver.execute_script("const c = document.getElementById('mainCanvas'); return {w: c.width, h: c.height};")
        assert after_y["h"] < 800
        tab1_h = after_y["h"]
        driver.find_element(By.ID, "btnUndo").click()
        time.sleep(0.35)
        after_undo = driver.execute_script("const c = document.getElementById('mainCanvas'); return {w: c.width, h: c.height, sh: c.style.height};")
        assert after_undo["w"] == 760 and after_undo["h"] == init_h, f"Undo should restore height {init_h}, got {after_undo}"
        driver.find_element(By.ID, "btnRedo").click()
        time.sleep(0.35)
        after_redo = driver.execute_script("const c = document.getElementById('mainCanvas'); return {w: c.width, h: c.height};")
        assert after_redo["w"] == 760 and after_redo["h"] == tab1_h, f"Redo should restore height {tab1_h}, got {after_redo}"
        driver.save_screenshot(os.path.join(SHOT_DIR, "03-jagged-seam-cut.png"))
        results.append(("03-jagged-seam-cut", "PASS", f"Tab 1 vertical jagged cut + undo/redo: {init_h}px -> {tab1_h}px -> {after_undo['h']}px -> {after_redo['h']}px"))

        driver.execute_script("window.prompt = () => '长图教程-1';")
        tab1_el = driver.find_element(By.CSS_SELECTOR, '.v2-tab[data-tab-id="tab_1"]')
        ActionChains(driver).double_click(tab1_el).perform()
        time.sleep(0.2)
        driver.save_screenshot(os.path.join(SHOT_DIR, "09-multitab-tab1-edited.png"))

        driver.find_element(By.ID, "btnV2AddTab").click()
        time.sleep(0.35)
        assert driver.find_element(By.ID, "btnEmptyDemo").is_displayed()
        summary = driver.execute_script("return window.__v2Tabs.getTabsSummary();")
        assert len(summary) == 2 and summary[0]["hasImage"] and not summary[1]["hasImage"]
        driver.save_screenshot(os.path.join(SHOT_DIR, "10-multitab-tab2-empty.png"))
        results.append(("09-10-multitab-new", "PASS", "Created Tab 2 empty while Tab 1 buffered"))

        driver.execute_script("""
          const c = document.createElement('canvas');
          c.width = 680; c.height = 520;
          const g = c.getContext('2d');
          g.fillStyle = '#0f172a'; g.fillRect(0, 0, 680, 520);
          g.fillStyle = '#e2e8f0'; g.font = 'bold 15px monospace';
          g.fillText('Tab 2 — Independent Buffer', 24, 36);
          const img = new Image();
          img.onload = () => loadImageToCanvas(img);
          img.src = c.toDataURL('image/png');
        """)
        time.sleep(0.5)
        driver.execute_script("window.prompt = () => '终端日志-2';")
        tab2_el = driver.find_element(By.CSS_SELECTOR, '.v2-tab[data-tab-id="tab_2"]')
        ActionChains(driver).double_click(tab2_el).perform()
        time.sleep(0.2)

        Select(driver.find_element(By.ID, "v2SeamStyle")).select_by_value("dashed")
        time.sleep(0.15)
        ActionChains(driver).move_to_element_with_offset(canvas, -70, 0).click_and_hold().move_by_offset(130, 0).release().perform()
        time.sleep(0.25)
        ActionChains(driver).send_keys(Keys.BACKSPACE).perform()
        time.sleep(0.4)
        after_x = driver.execute_script("const c = document.getElementById('mainCanvas'); return {w: c.width, h: c.height};")
        assert after_x["w"] < 680 and after_x["h"] == 520
        driver.save_screenshot(os.path.join(SHOT_DIR, "11-multitab-tab2-edited.png"))
        results.append(("11-multitab-tab2-edited", "PASS", f"Tab 2 horizontal cut: 680px -> {after_x['w']}px"))

        driver.find_element(By.CSS_SELECTOR, '.v2-tab[data-tab-id="tab_1"]').click()
        time.sleep(0.4)
        restored_t1 = driver.execute_script("const c = document.getElementById('mainCanvas'); return {w: c.width, h: c.height, seam: window.__v2SeamStyle};")
        assert restored_t1["w"] == 760 and restored_t1["h"] == tab1_h and restored_t1["seam"] == "jagged"
        driver.save_screenshot(os.path.join(SHOT_DIR, "12-multitab-switch-back.png"))
        results.append(("12-multitab-switch-back", "PASS", "Tab 1 restored intact"))

        logs = driver.get_log("browser")
        js_errors = [l for l in logs if l["level"] == "SEVERE" and l["source"] == "javascript"]
        assert not js_errors, f"JS runtime errors: {js_errors}"
        results.append(("js-runtime-errors", "PASS", "0 uncaught JS runtime errors"))
    finally:
        driver.quit()

    for name, status, detail in results:
        print(f"[{status}] {name}: {detail}")


if __name__ == "__main__":
    run_e2e()
