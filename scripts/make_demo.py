"""API 키 없이 화면을 확인하기 위한 가상 데이터. 브랜드와 수치는 모두 지어낸 것이다."""
import json
import random
from pathlib import Path

from build_pages import enrich

MODELS = [
    ("openai/gpt-6-luna", "GPT-6 Luna"), ("serpapi/naver-ai-overview", "Naver AI Briefing"),
    ("anthropic/claude-haiku-5.5", "Claude Haiku 5.5"), ("google/gemini-3.5-flash-lite", "Gemini 3.5 Flash-Lite"),
    ("serpapi/google-ai-overview", "Google AI Overviews"), ("serpapi/naver-ai-mode", "Naver AI Tab"),
]
SETS = {
    "demo-cafe": ("가상 카페", "달빛커피 구름로스터스 콩한알 느린오후 파란머그 열두시카페 모카정류장 솔방울커피 하루한잔 언덕위원두 새벽라떼 종이컵상회"),
    "demo-toy": ("가상 장난감", "뚝딱블록 꼬마공방 별똥별토이 나무기차 반짝퍼즐 둥둥인형 상상상자 콩콩로봇 무지개조각 아기곰상점 딸깍큐브 바람개비랩"),
}
rnd = random.Random(7)
cats = []
for key, (name, brands) in SETS.items():
    rows = []
    for i, b in enumerate(brands.split()):
        base = 0.62 - i * 0.04
        rows.append({"name": b, "rank": i + 1, "rates": {
            m: round(min(0.95, max(0, base + rnd.uniform(-0.28, 0.28))), 2) for m, _ in MODELS}})
    cats.append({"key": key, "name": name, "models": [{"id": a, "name": b} for a, b in MODELS], "brands": rows})
out = Path(__file__).resolve().parent.parent / "site" / "data" / "demo.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(enrich({"demo": True, "categories": cats}), ensure_ascii=False, indent=1), encoding="utf-8")
