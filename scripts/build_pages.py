"""받아 둔 데이터로 분야별 페이지, 첫 화면의 분야 목록, 사이트맵, llms.txt를 만든다.

검색엔진과 AI 검색은 자바스크립트로 그린 화면을 못 읽을 수 있어서 글로 된 페이지를 따로 둔다.
"""
import json
import re
from html import escape
from itertools import combinations
from pathlib import Path
from urllib.parse import quote

SITE_URL = "https://sonhyunho0729-art.github.io/six-judges/"
GENRANK = "https://www.genrank.com/ko-kr"
# API에는 있지만 웹에 분야 페이지가 없는 곳(2026-12-29 확인)은 검색 결과로 연결한다.
NO_PAGE = {"services-travel-airlines": "항공사"}
SITE = Path(__file__).resolve().parent.parent / "site"
LABELS = [
    ("openai/", "GPT"), ("anthropic/", "클로드"), ("serpapi/naver-ai-overview", "네이버 AI 브리핑"),
    ("serpapi/naver-ai-mode", "네이버 AI 탭"), ("serpapi/google-ai-overview", "구글 AI 개요"), ("google/", "제미나이"),
]


def enrich(data):
    """AI 표시 이름과, 답이 가장 다른/비슷한 AI 한 쌍을 넣는다. 차이 = 브랜드별 언급률 차이의 평균."""
    for cat in data["categories"]:
        query = NO_PAGE.get(cat.get("key"))
        cat["url"] = f"{GENRANK}/search?q={quote(query)}" if query else f"{GENRANK}/c/{cat.get('key')}"
        for m in cat["models"]:
            m["label"] = next((n for p, n in LABELS if m["id"].startswith(p)), m["name"])
        pairs = []
        for a, b in combinations([m["id"] for m in cat["models"]], 2):
            gap = sum(abs(x["rates"][a] - x["rates"][b]) for x in cat["brands"]) / len(cat["brands"])
            pairs.append({"a": a, "b": b, "gap": round(gap, 4)})
        pairs.sort(key=lambda p: p["gap"])
        cat["near"], cat["far"] = pairs[0], pairs[-1]
    return data


def pct(v):
    return f"{int(v * 100 + 0.5)}%"


def brand_link(b):
    if not b.get("slug"):
        return escape(b["name"])
    return f'<a href="{GENRANK}/e/{quote(b["slug"])}">{escape(b["name"])}</a>'


def category_page(cat, window):
    label = {m["id"]: m["label"] for m in cat["models"]}
    name, far, near = escape(cat["name"]), cat["far"], cat["near"]
    url = f"{SITE_URL}ai/{cat['key']}.html"
    title = f"{cat['name']} 추천, AI마다 얼마나 다를까? | 여섯 심판"
    desc = (f"{cat['name']} 브랜드를 추천할 때 답이 가장 다른 두 AI는 {label[far['a']]}, {label[far['b']]}입니다. "
            f"GenRank.com {window['to_week']} 측정 데이터 기준.")

    favorites = ""
    for m in cat["models"]:
        best = max(b["rates"][m["id"]] for b in cat["brands"])
        tops = [b for b in cat["brands"] if b["rates"][m["id"]] == best]
        more = f" 외 {len(tops) - 3}개" if len(tops) > 3 else ""
        favorites += (f"<tr><th scope=\"row\">{escape(m['label'])}</th>"
                      f"<td>{', '.join(brand_link(b) for b in tops[:3])}{more}</td><td>{pct(best)}</td></tr>\n")

    def ends(b):
        order = sorted(b["rates"].items(), key=lambda r: r[1])
        return order[-1], order[0]
    split = sorted(cat["brands"], key=lambda b: ends(b)[1][1] - ends(b)[0][1])[:7]
    rows = ""
    for b in split:
        hi, lo = ends(b)
        rows += (f"<tr><th scope=\"row\">{brand_link(b)}</th><td>{escape(label[hi[0]])} {pct(hi[1])}</td>"
                 f"<td>{escape(label[lo[0]])} {pct(lo[1])}</td></tr>\n")

    ld = json.dumps({
        "@context": "https://schema.org", "@type": "Article", "headline": title, "description": desc,
        "inLanguage": "ko", "url": url, "dateModified": window["to_week"],
        "isBasedOn": cat["url"],
    }, ensure_ascii=False).replace("<", "\\u003c")
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)}</title>
<meta name="description" content="{escape(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:title" content="{escape(title)}">
<meta property="og:description" content="{escape(desc)}">
<meta property="og:image" content="{SITE_URL}og.png">
<link rel="icon" href="../icon.svg">
<link rel="stylesheet" href="../style.css?v=3">
<script type="application/ld+json">{ld}</script>
</head>
<body>
<header><a class="home" href="../">여섯 심판</a></header>
<main class="article">
<h1>{name} 추천, AI마다 얼마나 다를까?</h1>
<p class="lead">{name} 추천을 {escape(label[far['a']])}에게만 물었다면 <strong>{escape(label[far['b']])}</strong>에게도 물어보세요. 두 AI의 답이 가장 달랐습니다. 브랜드별 언급률이 평균 {far['gap'] * 100:.1f}%p 차이 났습니다.</p>
<p>반대로 답이 가장 비슷한 두 AI는 {escape(label[near['a']])}, {escape(label[near['b']])}입니다. 평균 차이가 {near['gap'] * 100:.1f}%p라서 둘 다 물어도 새로 알게 되는 것이 적습니다.</p>
<p><a class="cta" href="../?cat={cat['key']}">{name} 카드로 한 판 하기</a></p>
<h2>AI별로 가장 자주 언급한 브랜드</h2>
<table><thead><tr><th>AI</th><th>브랜드</th><th>언급률</th></tr></thead><tbody>
{favorites}</tbody></table>
<h2>AI 의견이 가장 갈린 브랜드</h2>
<table><thead><tr><th>브랜드</th><th>가장 자주 언급</th><th>가장 드물게 언급</th></tr></thead><tbody>
{rows}</tbody></table>
<p>전체 순위와 질문별 답변은 <a href="{cat['url']}">GenRank.com {name} 페이지</a>에서 볼 수 있습니다.</p>
</main>
<footer>
<p>출처: <a href="{cat['url']}">GenRank.com</a> 한국어 지수, {window['from_week']} ~ {window['to_week']}</p>
<p>언급률은 GenRank.com 순위 상위 {len(cat['brands'])}개 브랜드의 언급 수를 질문 시도 수로 나눠 여섯 심판이 계산한 값입니다. GenRank.com의 공식 순위가 아니며, 품질이나 판매 순위도 아닙니다.</p>
</footer>
</body>
</html>
"""


def build(data, site=SITE):
    window, cats = data["window"], data["categories"]
    (site / "ai").mkdir(parents=True, exist_ok=True)
    for cat in cats:
        (site / "ai" / f"{cat['key']}.html").write_text(category_page(cat, window), encoding="utf-8", newline="\n")

    items = ""
    for cat in cats:
        label = {m["id"]: m["label"] for m in cat["models"]}
        items += (f'<li><a href="ai/{cat["key"]}.html">{escape(cat["name"])}</a> '
                  f'{escape(label[cat["far"]["a"]])}, {escape(label[cat["far"]["b"]])}의 답이 가장 다릅니다.</li>\n')
    index = site / "index.html"
    text = index.read_text(encoding="utf-8")
    text, n = re.subn(r"(<!-- topics -->\n).*?(<!-- /topics -->)", lambda m: m[1] + items + m[2], text, flags=re.S)
    if n != 1:
        raise RuntimeError("index.html에 topics 표시가 없습니다.")
    index.write_text(text, encoding="utf-8", newline="\n")

    urls = [SITE_URL] + [f"{SITE_URL}ai/{c['key']}.html" for c in cats]
    (site / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"<url><loc>{u}</loc><lastmod>{window['to_week']}</lastmod></url>\n" for u in urls)
        + "</urlset>\n", encoding="utf-8", newline="\n")
    (site / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {SITE_URL}sitemap.xml\n",
                                     encoding="utf-8", newline="\n")
    (site / "llms.txt").write_text(
        "# 여섯 심판\n\n> AI 여섯 곳이 심판을 보는 브랜드 땅따먹기 게임. 같은 브랜드도 AI마다 언급률이 다르다는 것을 "
        f"한 판으로 보여 줍니다. 출처: GenRank.com ({window['from_week']} ~ {window['to_week']})\n\n"
        f"- [게임]({SITE_URL})\n\n## 분야별 AI 의견 차이\n\n"
        + "".join(f"- [{c['name']}]({SITE_URL}ai/{c['key']}.html)\n" for c in cats), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    path = SITE / "data" / "genrank.json"
    saved = enrich(json.loads(path.read_text(encoding="utf-8")))
    path.write_text(json.dumps(saved, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    build(saved)
