import csv, re, html
from pathlib import Path


def rows(name):
    with Path("data/raw", name + ".csv").open(encoding="cp949", newline="") as file:
        return list(csv.DictReader(file))


def attach_csv(pois):
    lawns = {r["장소"]: r for r in rows("잔디시설정보")}
    faqs = rows("FAQ")

    def clean(text):
        return " ".join(html.unescape(re.sub("<[^>]*>", " ", text)).split()).replace(
            "평화의광장", "평화의 광장"
        )

    details = {}
    for p in pois:
        name = p["name"]["ko"]
        info = {}
        matches = []
        lawn = lawns.get(name)
        if lawn:
            info[lawn["개방시간"]] = lawn["개방내용"]
            info["기관 안내"] = lawn["링크"]
        keys = [name, *p["name"].get("aliases", [])]
        if p["kind"] == "parking":
            keys.append("주차")
        for row in faqs:
            key = next((k for k in keys if k in row["제목"]), None)
            if key:
                matches.append(
                    dict(
                        question=clean(row["제목"]),
                        answer=clean(row["내용"]),
                        keyword=key,
                    )
                )
        if info or matches:
            details[p["id"]] = {
                "source": "kspo-csv",
                "confidence": "measured",
                "info": info,
                "faq": matches[:5],
            }
    return {
        "details": details,
        "lawnRestriction": lawns["잔디통제시기"]["개방내용"],
        "unlocatedLawns": ["전시마당"],
        "performances": {
            "source": "kspo-csv",
            "file": "영문_공연정보.csv",
            "columns": list(rows("영문_공연정보")[0]),
            "venueMatches": [],
        },
    }
