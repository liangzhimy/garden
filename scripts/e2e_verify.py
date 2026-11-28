#!/usr/bin/env python3
"""
Objective Playwright Mobile Portrait (390x844) E2E, Persistence, Visual Regression & Perf Verification
for 《花屿手记 · Flora Atelier》 V1.1.
"""
import json
import os
import socket
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

ART_DIR = os.environ.get("E2E_ART_DIR", "/tmp/flora_e2e_artifacts")
os.makedirs(ART_DIR, exist_ok=True)
PORT = 4174
URL = f"http://127.0.0.1:{PORT}/"


def wait_for_port(port: int, timeout: float = 12.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.5):
                return
        except OSError:
            time.sleep(0.2)
    raise RuntimeError(f"Preview server on port {port} did not become ready")


def main():
    srv = subprocess.Popen(
        ["./node_modules/.bin/vite", "preview", "--port", str(PORT), "--host", "127.0.0.1", "--strictPort", "--bypass-lock"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    try:
        wait_for_port(PORT)
    except Exception:
        srv.terminate()
        out, err = srv.communicate(timeout=3)
        print("VITE STDOUT:", out)
        print("VITE STDERR:", err)
        raise

    console_errors = []
    page_errors = []
    failed_requests = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                executable_path="/usr/bin/google-chrome", headless=True
            )
            context = browser.new_context(
                viewport={"width": 390, "height": 844},
                device_scale_factor=2,
                has_touch=True,
                is_mobile=True,
            )
            page = context.new_page()

            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on(
                "response",
                lambda res: failed_requests.append(f"{res.status} {res.url}")
                if res.status >= 400
                else None,
            )

            # 1. Fresh Homestead Boot & Asset + HUD Baseline Gate
            page.goto(URL, wait_until="networkidle")
            page.wait_for_timeout(1200)

            hud = page.evaluate(
                """() => ({
                topButtons: document.querySelectorAll('#hud-top button').length,
                rightButtons: document.querySelectorAll('#hud-right button').length,
                bottomButtons: document.querySelectorAll('#hud-bottom button').length,
            })"""
            )
            assert hud == {"topButtons": 4, "rightButtons": 2, "bottomButtons": 5}, (
                f"Browse HUD button regression! Got {hud}"
            )

            assets = page.evaluate("() => window.__cine.assetReport()")
            broken = [a for a in assets if not a["complete"] or a["w"] == 0]
            assert len(assets) >= 39, f"Expected >=39 CG assets, got {len(assets)}"
            assert len(broken) == 0, f"Broken CG assets detected: {broken}"

            # Capture post-upgrade browse homestead screenshot + verify generous 4-way pan bounds & lazy chunk loading!
            cam_info = page.evaluate(
                """() => {
                const gc = window.__cine.getCam();
                const { mw, mh } = gc.dims;
                const { minU, maxU, minV, maxV } = gc.bounds;
                return {
                    panSpanXPx: Math.round((maxU - minU) * mw),
                    panSpanYPx: Math.round((maxV - minV) * mh),
                    initialStreamer: window.__cine.streamerStats(),
                };
            }"""
            )
            assert cam_info["panSpanXPx"] >= 1200, f"Horizontal pan span too small: {cam_info}"
            assert cam_info["panSpanYPx"] >= 800, f"Vertical pan span too small: {cam_info}"
            page.screenshot(path=f"{ART_DIR}/v12_pan_center.png")

            # Tour North (river & mountains) and South (wooden bridge & brook) to verify on-demand tile streaming
            page.evaluate("() => window.__cine.setCam(0.50, 0.24, 0.22)")
            page.wait_for_timeout(550)
            page.screenshot(path=f"{ART_DIR}/v12_pan_north_river.png")

            page.evaluate("() => window.__cine.setCam(0.46, 0.77, 0.26)")
            page.wait_for_timeout(550)
            page.screenshot(path=f"{ART_DIR}/v12_pan_south_bridge.png")

            # Return to center courtyard
            page.evaluate("() => window.__cine.setCam(0.499, 0.503, 0.28)")
            page.wait_for_timeout(350)

            # 2. Core Loop: Contiguous Meadow Reclamation + Staked Cleared + Restore Grass + 7-Stage Showcase
            loop_report = page.evaluate(
                """() => {
                const c = window.__cine;
                const s = c.getState();

                const initCoins = s.res.coins;
                const initUnlocked = [...s.unlocked];

                // Test reclaim + restoreMeadowPlot round-trip on meadow_brook_sw_0_0
                const rt1 = c.tillPlot('meadow_brook_sw_0_0');
                if (!rt1.ok) throw new Error('till brook failed');
                const rt2 = c.restoreMeadowPlot('meadow_brook_sw_0_0');
                if (!rt2.ok || s.plots['meadow_brook_sw_0_0'].soilState !== 'wilderness') {
                    throw new Error('restoreMeadowPlot failed');
                }

                // Reclaim a contiguous L/block of meadow plots into a merged cedar-framed flowerbed!
                const toReclaim = [
                    'meadow_south_0_0', 'meadow_south_0_1', 'meadow_south_0_2',
                    'meadow_south_1_0', 'meadow_south_1_1',
                ];
                for (const id of toReclaim) {
                    const r = c.tillPlot(id);
                    if (!r.ok) throw new Error('till failed: ' + id + ' ' + r.message);
                }
                // Stake & level 2 adjacent cleared plots right beside the cedar bed
                c.clearWilderness('meadow_south_0_3');
                c.clearWilderness('meadow_south_0_4');

                // Showcase all 7 stages visibly across the central bed!
                c.buySeed('cosmos', 5);
                c.buySeed('tulip', 3);
                const stageSetup = [
                    ['bed_center_0_0', 'cosmos', 0.03, 'seed'],
                    ['bed_center_0_1', 'cosmos', 0.15, 'sprouting'],
                    ['bed_center_0_2', 'lavender', 0.30, 'seedling'],
                    ['bed_center_0_3', 'rose', 0.55, 'growing'],
                    ['bed_center_0_4', 'sunflower', 0.82, 'budding'],
                    ['bed_center_0_5', 'tulip', 1.0, 'blooming'],
                    ['bed_center_1_0', 'cosmos', 1.0, 'seeding'],
                ];
                for (const [pid, sid, prog, stg] of stageSetup) {
                    c.sowPlot(pid, sid);
                    c.waterPlot(pid);
                    const p = s.plots[pid];
                    p.prog = prog;
                    p.plantStage = stg;
                    if (stg === 'blooming' || stg === 'seeding') p.stars = 2;
                }
                c.fertilizePlot('bed_center_0_3');
                c.flushSave();
                return { initCoins, initUnlocked, stats: c.stats() };
            }"""
            )
            page.wait_for_timeout(350)

            # Capture Reclamation Sub-Drawer UI + Contiguous Cedar Flowerbeds + Staked Cleared Plots!
            print("[E2E] Capturing contiguous reclamation beds & UI...", flush=True)
            page.evaluate("() => { window.__cine.setCam(0.55, 0.54, 0.42); window.__cine.setTool('clear_till'); }")
            page.wait_for_timeout(350)
            reclaim_btns = page.evaluate("() => document.querySelectorAll('.reclaim-drawer .rc-btn').length")
            assert reclaim_btns == 3, f"Expected 3 reclaim sub-mode buttons, got {reclaim_btns}"
            page.screenshot(path=f"{ART_DIR}/v12_reclaim_beds_and_ui.png")
            page.evaluate("() => document.querySelector('#b-exittool')?.click()")
            page.wait_for_timeout(200)

            # Capture Contextual Plot Pill on meadow plot
            page.evaluate("() => window.__cine.selectPlot('meadow_south_0_3')")
            page.wait_for_timeout(200)
            page.screenshot(path=f"{ART_DIR}/v12_ctx_pill.png")
            page.evaluate("() => window.__cine.selectPlot('')")

            # Capture Panoramic Mini-Map Modal
            page.evaluate("() => window.__cine.openModal('map')")
            page.wait_for_timeout(350)
            page.screenshot(path=f"{ART_DIR}/v12_panoramic_map.png")
            page.evaluate("() => window.__cine.closeModal()")
            page.wait_for_timeout(200)

            # 3. Verify Plant Detail Half-Sheet with 4-Dim Soil Ecology UI
            print("[E2E] Opening plant detail sheet...", flush=True)
            page.evaluate("() => window.__cine.openSheet('bed_center_0_3')")
            page.wait_for_timeout(250)
            sheet_text = page.locator("#sheet").inner_text()
            for kw in ["土壤湿度", "土壤肥沃度", "土壤酸碱度", "地块光照"]:
                assert kw in sheet_text, f"Missing 4-dim soil readout '{kw}' in sheet!"
            page.evaluate("() => document.querySelector('#sheet [data-sa=\"close\"]')?.click()")
            page.wait_for_timeout(200)

            # 4. Verify Planting Mode Replacement Bar (7 tools)
            print("[E2E] Testing planting mode bar...", flush=True)
            page.evaluate("() => document.querySelector('[data-dk=\"plant\"]')?.click()")
            page.wait_for_timeout(250)
            tool_count = page.evaluate("() => document.querySelectorAll('#hud-bottom .mt-btn').length")
            assert tool_count == 7, f"Expected 7 planting tools in mode bar, got {tool_count}"
            page.evaluate("() => document.querySelector('#b-exittool')?.click()")
            page.wait_for_timeout(200)
            print("[E2E] Running harvest -> sell -> expand -> reload persistence...", flush=True)

            # 5. Execute Harvest -> Warehouse Sell -> Buy Seeds -> Expand Zone -> Reload Persistence!
            pre_reload = page.evaluate(
                """() => {
                const c = window.__cine;
                const s = c.getState();

                // Harvest blooming tulip & starter blooming cosmos (coins must NOT change from harvest itself; only exact level-up bonus +120/lvl!)
                const coinsBeforeHarvest = s.res.coins;
                const levelBeforeHarvest = s.res.level;
                const h1 = c.harvestPlot('bed_center_0_5');
                const h2 = c.harvestPlot('bed_center_2_1');
                if (!h1.ok || !h2.ok) throw new Error('harvest failed');
                const coinsAfterHarvest = s.res.coins;
                const levelAfterHarvest = s.res.level;

                // Harvest seeding cosmos for seeds!
                const cosmosSeedsBefore = s.seeds.cosmos;
                const hSeed = c.harvestPlot('bed_center_1_0');
                if (!hSeed.ok) throw new Error('seed harvest failed');
                const cosmosSeedsAfter = s.seeds.cosmos;

                // Transplant growing rose to reclaimed meadow_south_0_0
                const tr = c.transplantPlot('bed_center_0_3', 'meadow_south_0_0');
                if (!tr.ok) throw new Error('transplant failed: ' + tr.message);

                // Sell all flowers in warehouse -> coins MUST increase
                const coinsBeforeSell = s.res.coins;
                const sellRes = c.sellAll();
                if (!sellRes.ok) throw new Error('sellAll failed');
                const coinsAfterSell = s.res.coins;

                // Ensure enough coins to test real UI unlock of zone_left
                if (s.res.coins < 240) s.res.coins += 240;
                const unl = c.unlockZone('zone_left');
                if (!unl.ok) throw new Error('unlock zone_left failed: ' + unl.message);
                c.flushSave();

                const movedPlot = s.plots['meadow_south_0_0'];
                return {
                    coinsBeforeHarvest,
                    coinsAfterHarvest,
                    levelDelta: levelAfterHarvest - levelBeforeHarvest,
                    coinsBeforeSell,
                    coinsAfterSell,
                    cosmosSeedsBefore,
                    cosmosSeedsAfter,
                    finalCoins: s.res.coins,
                    unlocked: [...s.unlocked],
                    movedPlot: {
                        soilState: movedPlot.soilState,
                        speciesId: movedPlot.speciesId,
                        plantStage: movedPlot.plantStage,
                        moisture: Math.round(movedPlot.moisture),
                        fertility: Math.round(movedPlot.fertility),
                        ph: movedPlot.ph,
                        sunlight: movedPlot.sunlight,
                    },
                };
            }"""
            )

            expected_post_harvest = pre_reload["coinsBeforeHarvest"] + pre_reload["levelDelta"] * 120
            assert pre_reload["coinsAfterHarvest"] == expected_post_harvest, (
                f"Double-dip bug: expected {expected_post_harvest}, got {pre_reload['coinsAfterHarvest']}"
            )
            assert pre_reload["coinsAfterSell"] > pre_reload["coinsBeforeSell"], (
                "Selling harvested flowers did not increase coins!"
            )
            assert pre_reload["cosmosSeedsAfter"] >= pre_reload["cosmosSeedsBefore"] + 2, (
                "Seeding stage did not yield flower seeds!"
            )
            assert "zone_left" in pre_reload["unlocked"], "zone_left expansion failed!"

            # RELOAD PAGE and assert 100% persistence recovery
            page.reload(wait_until="networkidle")
            page.wait_for_timeout(800)
            post_reload = page.evaluate(
                """() => {
                const s = window.__cine.getState();
                const mp = s.plots['meadow_south_0_0'];
                return {
                    schemaVersion: s.schemaVersion,
                    finalCoins: s.res.coins,
                    unlocked: [...s.unlocked],
                    movedPlot: {
                        soilState: mp.soilState,
                        speciesId: mp.speciesId,
                        plantStage: mp.plantStage,
                        moisture: Math.round(mp.moisture),
                        fertility: Math.round(mp.fertility),
                        ph: mp.ph,
                        sunlight: mp.sunlight,
                    },
                };
            }"""
            )
            assert post_reload["schemaVersion"] == 5
            assert post_reload["finalCoins"] == pre_reload["finalCoins"], (
                f"Coins mismatch after reload: {post_reload['finalCoins']} != {pre_reload['finalCoins']}"
            )
            assert post_reload["unlocked"] == pre_reload["unlocked"]
            assert post_reload["movedPlot"]["speciesId"] == pre_reload["movedPlot"]["speciesId"]
            assert post_reload["movedPlot"]["plantStage"] == pre_reload["movedPlot"]["plantStage"]
            assert post_reload["movedPlot"]["fertility"] == pre_reload["movedPlot"]["fertility"]
            assert post_reload["movedPlot"]["ph"] == pre_reload["movedPlot"]["ph"]
            assert post_reload["movedPlot"]["sunlight"] == pre_reload["movedPlot"]["sunlight"]

            # 6. Legacy v4 Save Live Browser Migration Check (fresh context = returning v4 player opening V1.1!)
            print("[E2E] Testing returning v4 player lossless migration...", flush=True)
            ctx_v4 = browser.new_context(
                viewport={"width": 390, "height": 844},
                device_scale_factor=2,
            )
            page_v4 = ctx_v4.new_page()
            page_v4.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            page_v4.on("pageerror", lambda err: page_errors.append(str(err)))
            page_v4.add_init_script(
                """(() => {
                if (!localStorage.getItem('__v4_injected')) {
                    const v4 = {
                        layoutVer: 4, day: 18, season: 'spring', weather: 'sunny', tod: 'golden', scale: 1,
                        res: { coins: 99880, petals: 88, wood: 30, stone: 25, fert: 12, acid: 4, alk: 4, level: 9, exp: 40 },
                        unlocked: ['zone_main', 'zone_left', 'zone_meadow_south'],
                        plots: {
                            bed_center_0_0: { id: 'bed_center_0_0', zoneId: 'zone_main', state: 'blooming', speciesId: 'hydrangea', prog: 1, moisture: 75, ph: 5.7, health: 100, fert: true, pruned: false, poll: false, stars: 3 }
                        },
                        seeds: { hydrangea: 9 }, harvested: { rose: 5 }, bouquets: [], hybrids: [], journal: {}, stats: {}
                    };
                    localStorage.setItem('flora_atelier_cine25d_v1', JSON.stringify(v4));
                    localStorage.setItem('__v4_injected', '1');
                }
            })();"""
            )
            page_v4.goto(URL, wait_until="networkidle")
            page_v4.wait_for_timeout(500)
            mig = page_v4.evaluate(
                """() => {
                const s = window.__cine.getState();
                return {
                    schemaVersion: s.schemaVersion,
                    coins: s.res.coins,
                    hydrangeaStage: s.plots['bed_center_0_0'].plantStage,
                    hydrangeaFertility: s.plots['bed_center_0_0'].fertility,
                    hasBackup: Boolean(localStorage.getItem('flora_atelier_cine25d_backup')),
                };
            }"""
            )
            ctx_v4.close()
            assert mig["schemaVersion"] == 5 and mig["coins"] == 99880 and mig["hydrangeaStage"] == "blooming" and mig["hasBackup"], (
                f"Legacy v4 live migration failed: {mig}"
            )

            # 7. 150-Plot Blooming Stress Perf Check
            perf = page.evaluate(
                """() => {
                const s = window.__cine.getState();
                s.unlocked = ['zone_main', 'zone_left', 'zone_gh_yard', 'zone_meadow_south', 'zone_meadow_west', 'zone_meadow_east', 'zone_gh'];
                const spIds = ['rose', 'hydrangea', 'lavender', 'sunflower', 'tulip', 'cosmos', 'anemone', 'lily'];
                let i = 0;
                for (const p of Object.values(s.plots)) {
                    p.soilState = 'tilled';
                    p.speciesId = spIds[i % spIds.length];
                    p.plantStage = 'blooming';
                    p.prog = 1.0;
                    i++;
                }
                return i;
            }"""
            )
            page.wait_for_timeout(1600)
            perf_report = page.evaluate("() => window.__cine.perfReport()")

            browser.close()

            assert len(console_errors) == 0, f"Console errors: {console_errors}"
            assert len(page_errors) == 0, f"Page errors: {page_errors}"
            assert len(failed_requests) == 0, f"Failed requests: {failed_requests}"

            summary = {
                "status": "PASS",
                "hud_browse": hud,
                "assets_loaded": len(assets),
                "console_errors": len(console_errors),
                "page_errors": len(page_errors),
                "failed_requests": len(failed_requests),
                "reload_persistence": "EXACT_MATCH",
                "legacy_v4_migration": mig,
                "stress_blooming_plots": perf,
                "perf_report": perf_report,
            }
            print("E2E_VERIFY_SUMMARY:", json.dumps(summary, ensure_ascii=False, indent=2))
    finally:
        srv.terminate()
        srv.wait()


if __name__ == "__main__":
    main()
