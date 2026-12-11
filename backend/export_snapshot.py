import json
import sys
from pathlib import Path

from db import get_connection
from main import get_fusion_status, get_latest_model, get_overview, get_radar, get_style_detail

BASE_DIR = Path(__file__).resolve().parent.parent
TMP_PLAIN_PATH = BASE_DIR / "data" / "tmp_snapshot_plain.json"


def export_lightweight_snapshot(top_n: int = 100):
    overview = get_overview()
    latest_model = get_latest_model()
    fusion_status = get_fusion_status()

    # Pull Top N styles ranked by 7-day surge probability among recently active styles (last 60 days),
    # plus backfill from all styles if fewer than top_n.
    radar_recent = get_radar(
        search="",
        stage="ALL",
        supplier="ALL",
        only_recent_days=60,
        min_stock=0,
        sort_by="prob_7d",
        limit=top_n,
        offset=0,
    )
    items = radar_recent["items"]
    seen = {it["style_no"] for it in items}

    if len(items) < top_n:
        radar_all = get_radar(
            search="",
            stage="ALL",
            supplier="ALL",
            only_recent_days=0,
            min_stock=0,
            sort_by="prob_7d",
            limit=top_n,
            offset=0,
        )
        for it in radar_all["items"]:
            if it["style_no"] not in seen and len(items) < top_n:
                items.append(it)
                seen.add(it["style_no"])

    # Also ensure top 1d surge alerts are included
    radar_1d = get_radar(
        search="",
        stage="ALL",
        supplier="ALL",
        only_recent_days=60,
        min_stock=0,
        sort_by="prob_1d",
        limit=25,
        offset=0,
    )
    for it in radar_1d["items"]:
        if it["style_no"] not in seen:
            items.append(it)
            seen.add(it["style_no"])

    items = items[:top_n]
    style_details = {}
    for idx, it in enumerate(items, 1):
        sn = it["style_no"]
        detail = get_style_detail(sn)
        # Keep last 150 days of daily series for lightweight fast static loading
        if len(detail["series"]) > 150:
            detail["series"] = detail["series"][-150:]
        style_details[sn] = detail
        if idx % 25 == 0 or idx == len(items):
            print(f"Exported style detail {idx}/{len(items)}")

    # Recalculate stage distribution for the Top N snapshot suppliers list cleanly
    payload = {
        "mode": "static_encrypted_lite",
        "top_n": len(items),
        "overview": overview,
        "radar_items": items,
        "style_details": style_details,
        "latest_model": latest_model,
        "fusion_status": fusion_status,
    }

    TMP_PLAIN_PATH.parent.mkdir(parents=True, exist_ok=True)
    TMP_PLAIN_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    size_kb = TMP_PLAIN_PATH.stat().st_size / 1024
    print(f"Wrote temporary plaintext snapshot: {TMP_PLAIN_PATH} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 100
    export_lightweight_snapshot(n)
