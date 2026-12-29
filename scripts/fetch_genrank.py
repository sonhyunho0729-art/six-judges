"""GenRank API v2에서 AI별 언급 데이터를 받아 site/data/genrank.json을 만든다.

키는 환경변수 GENRANK_API_KEY로만 받는다. 실패하면 기존 파일을 건드리지 않는다.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import build_pages

BASE = os.environ.get("GENRANK_BASE", "https://www.genrank.com/api/v2")
OUT = Path(__file__).resolve().parent.parent / "site" / "data" / "genrank.json"
KEYS = [
    "places-cafes", "services-restaurant-brands", "services-travel-airlines",
    "services-travel-booking", "services-financial-banks",
    "services-financial-creditcards", "services-education-online",
    "products-baby-toys",
]
MIN_BRANDS = 10
PAUSE = 6.5  # 일요일 한도(분당 10회)보다 느리게


def get(path, key, **params):
    url = f"{BASE}{path}?{urllib.parse.urlencode({'language': 'ko', **params})}"
    req = urllib.request.Request(url, headers={
        "Authorization": f"Bearer {key}", "User-Agent": "six-judges/1.0"})
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.load(res)


def convert(matrix, key):
    """matrix 응답 -> 게임용 분야. 브랜드가 부족하면 None."""
    rows = matrix["rows"]
    trials = {}
    for row in rows:
        for c in row["cells"]:
            trials[c["model_id"]] = max(trials.get(c["model_id"], 0), c["trials"])
    # 이번 기간에 실제로 측정된 AI만 심판이 된다.
    models = [{"id": s["model_id"], "name": s["name"]}
              for s in matrix["surfaces"] if trials.get(s["model_id"])]
    brands = []
    for row in rows:
        cells = {c["model_id"]: c for c in row["cells"]}
        rates = {}
        for m in models:
            c = cells.get(m["id"])
            if c and c["trials"]:
                rates[m["id"]] = round(c["mentions"] / c["trials"], 4)
        if len(rates) == len(models):
            brands.append({"name": row["name"], "slug": row.get("slug"), "rank": row["rank"], "rates": rates})
    if len(models) < 2 or len(brands) < MIN_BRANDS:
        return None
    cat = matrix["category"]
    return {"key": key, "name": cat.get("name_ko") or cat.get("name") or key,
            "models": models, "brands": brands}


def rebuild_saved():
    """수집에 실패해도 저장된 데이터로 페이지는 만들어 링크가 끊기지 않게 한다."""
    if OUT.exists():
        data = build_pages.enrich(json.loads(OUT.read_text(encoding="utf-8")))
        build_pages.build(data, OUT.parent.parent)


def main():
    key = os.environ.get("GENRANK_API_KEY", "").strip()
    if not key:
        sys.exit("GENRANK_API_KEY가 없습니다.")
    categories, window = [], None
    for i, name in enumerate(KEYS):
        if i:
            time.sleep(PAUSE)
        try:
            matrix = get(f"/categories/{name}/matrix", key, limit=20)
        except urllib.error.HTTPError as e:
            if e.code != 404:
                sys.exit(f"{name}: HTTP {e.code}. 기존 데이터를 유지합니다.")
            print(f"{name}: 없는 분야라 건너뜀")
            continue
        cat = convert(matrix, name)
        if cat is None:
            print(f"{name}: 브랜드가 {MIN_BRANDS}개보다 적어 건너뜀")
            continue
        categories.append(cat)
        window = window or matrix["window"]
        print(f"{name}: 브랜드 {len(cat['brands'])}개, AI {len(cat['models'])}곳")
    if not categories:
        sys.exit("쓸 수 있는 분야가 없습니다. 기존 데이터를 유지합니다.")
    data = build_pages.enrich({"source": "GenRank.com", "window": window, "categories": categories})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(OUT)
    build_pages.build(data, OUT.parent.parent)


if __name__ == "__main__":
    try:
        main()
    except BaseException:
        rebuild_saved()
        raise
