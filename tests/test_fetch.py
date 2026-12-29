"""가짜 API 서버로 수집 스크립트를 끝까지 돌려 본다. 응답 모양은 GenRank API v2 문서의 matrix를 따른다."""
import json
import os
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_pages
import fetch_genrank as fg


def matrix(n=12, dead=False):
    ids = ["a/x", "b/y", "c/z"]
    return {
        "category": {"key": "k", "name_ko": "카페"},
        "window": {"from_week": "2026-11-29", "to_week": "2026-12-20"},
        "surfaces": [{"model_id": m, "name": m, "role": "", "weight": 1} for m in ids],
        "rows": [{"id": i, "slug": str(i), "name": f"브랜드{i}", "rank": i + 1, "pinned": False,
                  "cells": [{"model_id": m, "trials": 0 if dead and m == "c/z" else 40, "mentions": i} for m in ids],
                  "total": {}} for i in range(n)],
    }


class Convert(unittest.TestCase):
    def test_rate(self):
        c = fg.convert(matrix(), "k")
        self.assertEqual(c["name"], "카페")
        self.assertEqual(c["brands"][10]["rates"]["a/x"], 0.25)

    def test_unmeasured_ai_is_not_a_judge(self):
        c = fg.convert(matrix(dead=True), "k")
        self.assertEqual([m["id"] for m in c["models"]], ["a/x", "b/y"])

    def test_too_few_brands(self):
        self.assertIsNone(fg.convert(matrix(9), "k"))


class Insight(unittest.TestCase):
    def test_upset(self):
        rows = [("일등", 1, .5, .2), ("이등", 2, .4, .2), ("꼴찌", 3, .1, .4)]
        up = build_pages.upset([{"name": n, "rank": r, "rates": {"a": a, "b": b}} for n, r, a, b in rows])
        self.assertEqual((up["low"], up["high"], up["model"], up["rate"], up["against"]), ("꼴찌", "일등", "b", .4, .2))

    def test_names_are_escaped(self):
        cat = fg.convert(matrix(), "k")
        cat["brands"][11]["name"] = "<script>x"
        data = build_pages.enrich({"categories": [cat]})
        page = build_pages.category_page(data["categories"][0], {"from_week": "1", "to_week": "2"})
        self.assertNotIn("<script>x", page)


class EndToEnd(unittest.TestCase):
    def run_main(self, handler_status):
        seen = []

        class H(BaseHTTPRequestHandler):
            def do_GET(self):
                seen.append((self.path, self.headers["Authorization"]))
                code = handler_status(len(seen))
                self.send_response(code)
                self.end_headers()
                self.wfile.write(json.dumps(matrix() if code == 200 else {"error": "x"}).encode())

            def log_message(self, *a):
                pass

        srv = HTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        out = Path(tmp.name) / "data" / "genrank.json"
        out.parent.mkdir()
        self.site = Path(tmp.name)
        (self.site / "index.html").write_text("<!-- topics -->\n<!-- /topics -->", encoding="utf-8")
        out.write_text("old", encoding="utf-8")
        with mock.patch.object(fg, "BASE", f"http://127.0.0.1:{srv.server_port}"), \
                mock.patch.object(fg, "OUT", out), mock.patch.object(fg, "PAUSE", 0), \
                mock.patch.dict(os.environ, {"GENRANK_API_KEY": "test-key"}):
            try:
                fg.main()
                failed = False
            except SystemExit:
                failed = True
        return failed, out.read_text(encoding="utf-8"), seen

    def test_success_skips_404(self):
        failed, text, seen = self.run_main(lambda n: 404 if n == 2 else 200)
        self.assertFalse(failed)
        self.assertEqual(len(json.loads(text)["categories"]), len(fg.KEYS) - 1)
        self.assertNotIn("test-key", text)
        page = (self.site / "ai" / "places-cafes.html").read_text(encoding="utf-8")
        self.assertIn("https://www.genrank.com/ko-kr/c/places-cafes", page)
        self.assertIn("../card/11.html", page)
        card = (self.site / "card" / "11.html").read_text(encoding="utf-8")
        self.assertIn("https://www.genrank.com/ko-kr/e/11", card)
        air = (self.site / "ai" / "services-travel-airlines.html").read_text(encoding="utf-8")
        self.assertIn("/ko-kr/search?q=%ED%95%AD%EA%B3%B5%EC%82%AC", air)
        self.assertNotIn("/c/services-travel-airlines", air)
        self.assertIn("출처: ", page)
        self.assertIn("ai/places-cafes.html", (self.site / "index.html").read_text(encoding="utf-8"))
        self.assertEqual((self.site / "sitemap.xml").read_text(encoding="utf-8").count("<loc>"), len(fg.KEYS) + 12)
        self.assertEqual(seen[0], ("/categories/places-cafes/matrix?language=ko&limit=20", "Bearer test-key"))

    def test_failure_keeps_old_file(self):
        failed, text, _ = self.run_main(lambda n: 429 if n == 3 else 200)
        self.assertTrue(failed)
        self.assertEqual(text, "old")


if __name__ == "__main__":
    unittest.main()
