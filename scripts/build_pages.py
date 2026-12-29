"""받아 둔 데이터로 분야별 공략, 브랜드별 카드 페이지, 첫 화면 목록, 사이트맵, llms.txt를 만든다.

검색엔진과 AI 검색은 자바스크립트로 그린 화면을 못 읽을 수 있어서 글로 된 페이지를 따로 둔다.
"""
import json
import re
import sys
from html import escape
from pathlib import Path
from urllib.parse import quote

SITE_URL = "https://sonhyunho0729-art.github.io/six-judges/"
GENRANK = "https://www.genrank.com/ko-kr"
SITE = Path(__file__).resolve().parent.parent / "site"
# API에는 있지만 웹에 분야 페이지가 없는 곳(2026-12-29 확인)은 검색 결과로 연결한다.
NO_PAGE = {"services-travel-airlines": "항공사"}
LABELS = [
    ("openai/", "GPT"), ("anthropic/", "클로드"), ("serpapi/naver-ai-overview", "네이버 AI 브리핑"),
    ("serpapi/naver-ai-mode", "네이버 AI 탭"), ("serpapi/google-ai-overview", "구글 AI 개요"), ("google/", "제미나이"),
]
MAP = "https://map.naver.com/p/search/"
WEB = "https://search.naver.com/search.naver?query="
# 판이 끝난 뒤 이긴 브랜드로 바로 할 일: 고르는 것, 버튼 글, 주소, 검색어 뒤에 붙는 말
GOALS = {
    "places-cafes": ("카페", "가까운 매장 찾기", MAP, ""),
    "services-restaurant-brands": ("밥집", "가까운 매장 찾기", MAP, ""),
    "services-travel-airlines": ("항공사", "항공권 찾아보기", WEB, " 항공권"),
    "services-travel-booking": ("여행 예약 앱", "할인 쿠폰 찾아보기", WEB, " 할인 쿠폰"),
    "services-financial-banks": ("은행", "예금 금리 찾아보기", WEB, " 예금 금리"),
    "services-financial-creditcards": ("신용카드", "연회비와 혜택 찾아보기", WEB, " 연회비 혜택"),
    "services-education-online": ("인강", "수강료 찾아보기", WEB, " 수강료"),
    "products-baby-toys": ("장난감", "가격 찾아보기", WEB, " 가격"),
}


def upset(brands):
    """순위가 한참 낮은 브랜드가 높은 브랜드를 이기는 심판. (순위 차이 x 언급률 차이)가 가장 큰 것."""
    best = None
    for low in brands:
        for high in brands:
            for m, rate in low["rates"].items():
                size = (low["rank"] - high["rank"]) * (rate - high["rates"][m])
                if low["rank"] > high["rank"] and rate > high["rates"][m] and (best is None or size > best[0]):
                    best = (size, {"low": low["name"], "lowRank": low["rank"], "high": high["name"],
                                   "highRank": high["rank"], "model": m, "rate": rate, "against": high["rates"][m]})
    return best and best[1]


def enrich(data):
    for cat in data["categories"]:
        key = cat.get("key", "")
        cat["url"] = f"{GENRANK}/search?q={quote(NO_PAGE[key])}" if key in NO_PAGE else f"{GENRANK}/c/{key}"
        label, button, base, suffix = GOALS.get(key, (cat.get("name", key), "검색해 보기", WEB, ""))
        cat["goal"] = {"label": label, "button": button, "base": base, "suffix": suffix}
        for m in cat["models"]:
            m["label"] = next((n for p, n in LABELS if m["id"].startswith(p)), m["name"])
        cat["upset"] = upset(cat["brands"])
    return data


def pct(v):
    return f"{int(v * 100 + 0.5)}%"


def brand_file(b):
    return re.sub(r"[^\w-]", "-", b["slug"]) + ".html"


def head(title, desc, url, based_on, window):
    ld = json.dumps({
        "@context": "https://schema.org", "@type": "Article", "headline": title, "description": desc,
        "inLanguage": "ko", "url": url, "dateModified": window["to_week"], "isBasedOn": based_on,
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
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Black+Han+Sans&amp;display=swap">
<link rel="stylesheet" href="../style.css?v=4">
<script type="application/ld+json">{ld}</script>
</head>
<body>
<header><a class="home" href="../">여섯 심판</a></header>
<main class="article">
"""


def foot(cat, window):
    return f"""</main>
<footer>
<p>출처: <a href="{escape(cat['url'])}">GenRank.com {escape(cat['name'])}</a>, {window['to_week']} 측정(최근 4주 {window['from_week']}부터)</p>
<p>%는 AI가 답변에서 브랜드를 언급한 비율(언급 수 ÷ 질문 시도 수)로, 여섯 심판이 계산한 값입니다. GenRank.com의 공식 순위가 아니며, 품질이나 판매 순위도 아닙니다.</p>
</footer>
</body>
</html>
"""


def linker(with_brands):
    def link(b):
        if with_brands and b.get("slug"):
            return f'<a href="../card/{quote(brand_file(b))}">{escape(b["name"])}</a>'
        return escape(b["name"])
    return link


def category_page(cat, window, with_brands=False):
    label = {m["id"]: m["label"] for m in cat["models"]}
    link, by_name = linker(with_brands), {b["name"]: b for b in cat["brands"]}
    name, goal, up = escape(cat["name"]), escape(cat["goal"]["label"]), cat["upset"]
    url = f"{SITE_URL}ai/{cat['key']}.html"
    title = f"{cat['goal']['label']} 판 공략: 어느 심판 옆에 둘까 | 여섯 심판"
    lead = f"{goal} 카드 {len(cat['brands'])}장의 강한 심판과 약한 심판입니다."
    desc = f"{cat['goal']['label']} 카드의 심판별 최강 카드와 이변. GenRank.com {window['to_week']} 측정."
    if up:
        lead = (f"{up['lowRank']}위 {link(by_name[up['low']])} 카드로 {up['highRank']}위 {link(by_name[up['high']])} 카드를 잡을 수 있습니다. "
                f"<strong>{escape(label[up['model']])}</strong> 심판 자리에서 {pct(up['rate'])} 대 {pct(up['against'])}로 이깁니다.")
        desc = (f"{up['lowRank']}위 {up['low']} 카드가 {up['highRank']}위 {up['high']} 카드를 이기는 자리는 "
                f"{label[up['model']]} 심판 옆입니다. GenRank.com {window['to_week']} 측정.")

    kings = ""
    for m in cat["models"]:
        best = max(b["rates"][m["id"]] for b in cat["brands"])
        tops = [b for b in cat["brands"] if b["rates"][m["id"]] == best]
        more = f" 외 {len(tops) - 3}장" if len(tops) > 3 else ""
        kings += (f"<tr><th scope=\"row\">{escape(m['label'])}</th>"
                  f"<td>{', '.join(link(b) for b in tops[:3])}{more}</td><td>{pct(best)}</td></tr>\n")

    first, rows = cat["brands"][0], ""
    wins = sorted(((b["rates"][m] - first["rates"][m], b, m) for b in cat["brands"][1:] for m in b["rates"]
                   if b["rates"][m] > first["rates"][m]), key=lambda w: -w[0])
    for _, b, m in wins[:6]:
        rows += (f"<tr><th scope=\"row\">{link(b)}</th><td>{escape(label[m])}</td>"
                 f"<td>{pct(b['rates'][m])} 대 {pct(first['rates'][m])}</td></tr>\n")
    beat = (f"<table><thead><tr><th>카드</th><th>둘 자리</th><th>언급률</th></tr></thead><tbody>\n{rows}</tbody></table>"
            if rows else f"<p>없습니다. 이번 측정에서 {link(first)} 카드는 어느 심판 앞에서도 지지 않습니다. 비기는 자리를 노리세요.</p>")
    return head(title, desc, url, cat["url"], window) + f"""<h1>{goal} 판 공략</h1>
<p class="lead">{lead}</p>
<p><a class="cta" href="../?cat={cat['key']}">{goal} 정하러 가기</a></p>
<h2>심판별로 가장 센 카드</h2>
<table><thead><tr><th>심판</th><th>카드</th><th>언급률</th></tr></thead><tbody>
{kings}</tbody></table>
<h2>1위 {escape(first['name'])} 카드를 잡는 카드</h2>
{beat}
<p>질문별 답변과 전체 순위는 <a href="{escape(cat['url'])}">GenRank.com {name}</a>에서 볼 수 있습니다.</p>
""" + foot(cat, window)


def brand_page(b, cat, window):
    label = {m["id"]: m["label"] for m in cat["models"]}
    name, goal = escape(b["name"]), escape(cat["goal"]["label"])
    order = sorted(b["rates"].items(), key=lambda r: -r[1])
    top, low = order[0], order[-1]
    url = f"{SITE_URL}card/{quote(brand_file(b))}"
    title = f"{b['name']} 카드 공략: {label[top[0]]} 심판 옆에 두세요 | 여섯 심판"
    desc = (f"{cat['goal']['label']} 카드 {b['name']}. 가장 센 자리는 {label[top[0]]}({pct(top[1])}), "
            f"가장 약한 자리는 {label[low[0]]}({pct(low[1])})입니다. GenRank.com {window['to_week']} 측정.")
    rows = ""
    for m, rate in order:
        others = [x["rates"][m] for x in cat["brands"] if x is not b]
        rows += (f"<tr><th scope=\"row\">{escape(label[m])}</th><td>{pct(rate)}</td>"
                 f"<td>{sum(rate > o for o in others)}승 {sum(rate < o for o in others)}패 {sum(rate == o for o in others)}무</td></tr>\n")
    prey = [x for x in cat["brands"] if x["rank"] < b["rank"] and x["rates"][top[0]] < top[1]]
    hunt = (f"<p>{escape(label[top[0]])} 자리에서는 순위가 더 높은 {', '.join(linker(True)(x) for x in prey[:5])} 카드도 이깁니다.</p>"
            if prey else "")
    page = f"{GENRANK}/e/{quote(b['slug'])}"
    return head(title, desc, url, page, window) + f"""<h1>{name} 카드</h1>
<p class="lead">가장 센 자리는 <strong>{escape(label[top[0]])}</strong> 심판 옆({pct(top[1])}), 피할 자리는 {escape(label[low[0]])} 심판 옆({pct(low[1])})입니다.</p>
{hunt}
<h2>심판별 상대 전적</h2>
<p>같은 {goal} 카드 {len(cat['brands']) - 1}장과 맞붙었을 때입니다.</p>
<table><thead><tr><th>심판</th><th>언급률</th><th>전적</th></tr></thead><tbody>
{rows}</tbody></table>
<p><a class="cta" href="../?cat={cat['key']}">{goal} 정하러 가기</a></p>
<p><a href="../ai/{cat['key']}.html">{goal} 판 공략</a>, <a href="{page}">GenRank.com {name}</a></p>
""" + foot(cat, window)


def build(data, site=SITE, with_brands=True):
    window, cats = data["window"], data["categories"]
    urls = [SITE_URL]
    (site / "ai").mkdir(parents=True, exist_ok=True)
    for cat in cats:
        (site / "ai" / f"{cat['key']}.html").write_text(category_page(cat, window, with_brands), encoding="utf-8", newline="\n")
        urls.append(f"{SITE_URL}ai/{cat['key']}.html")
    if with_brands:
        (site / "card").mkdir(exist_ok=True)
        done = set()
        for cat in cats:
            for b in cat["brands"]:
                if b.get("slug") and b["slug"] not in done:
                    done.add(b["slug"])
                    (site / "card" / brand_file(b)).write_text(brand_page(b, cat, window), encoding="utf-8", newline="\n")
                    urls.append(f"{SITE_URL}card/{quote(brand_file(b))}")

    items = ""
    for cat in cats:
        up, label = cat["upset"], {m["id"]: m["label"] for m in cat["models"]}
        fact = (f"{escape(label[up['model']])} 심판 앞에서는 {up['lowRank']}위 {escape(up['low'])} {pct(up['rate'])}, "
                f"{up['highRank']}위 {escape(up['high'])} {pct(up['against'])}" if up else "")
        items += f'<li><a href="ai/{cat["key"]}.html">{escape(cat["goal"]["label"])}</a> {fact} <a class="src" href="{escape(cat["url"])}">GenRank.com {window["to_week"]} 측정</a></li>\n'
    index = site / "index.html"
    text = index.read_text(encoding="utf-8")
    text, n = re.subn(r"(<!-- topics -->\n).*?(<!-- /topics -->)", lambda m: m[1] + items + m[2], text, flags=re.S)
    if n != 1:
        raise RuntimeError("index.html에 topics 표시가 없습니다.")
    index.write_text(text, encoding="utf-8", newline="\n")

    (site / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"<url><loc>{u}</loc><lastmod>{window['to_week']}</lastmod></url>\n" for u in urls)
        + "</urlset>\n", encoding="utf-8", newline="\n")
    (site / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {SITE_URL}sitemap.xml\n",
                                     encoding="utf-8", newline="\n")
    (site / "llms.txt").write_text(
        "# 여섯 심판\n\n> 점심 먹고 커피 어디로 갈지 못 정한 두 사람이 한 판 두는 브랜드 땅따먹기. AI 여섯 곳의 "
        f"브랜드 언급률이 심판입니다. 출처: GenRank.com ({window['to_week']} 측정)\n\n"
        f"- [게임]({SITE_URL})\n\n## 분야별 공략\n\n"
        + "".join(f"- [{c['goal']['label']}]({SITE_URL}ai/{c['key']}.html)\n" for c in cats), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    # 브랜드 페이지는 수가 많아 배포할 때만 만든다. 로컬에서 보려면 --brands
    path = SITE / "data" / "genrank.json"
    saved = enrich(json.loads(path.read_text(encoding="utf-8")))
    path.write_text(json.dumps(saved, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    build(saved, with_brands="--brands" in sys.argv)
