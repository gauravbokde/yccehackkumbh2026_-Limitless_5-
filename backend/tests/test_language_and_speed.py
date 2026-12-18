from fastapi.testclient import TestClient

from app.core.language_detector import detect_language, resolve_language


def test_language_detector_scripts_and_hinglish():
    assert detect_language("न्यूटन का दूसरा नियम समझाओ").language == "Hindi"
    assert detect_language("मला भौतिकशास्त्र समजावून सांगा आहे").language == "Marathi"
    assert detect_language("mujhe binary search samjhao kaise kaam karta hai").language == "Hinglish"
    assert detect_language("اشرح قانون أوم للدوائر الكهربائية").direction == "rtl"
    assert detect_language("اشرح قانون أوم").language == "Arabic"
    assert detect_language("Explícame cómo funciona la gravedad").language == "Spanish"
    assert detect_language("二次関数の微分を教えてください").language == "Japanese"
    assert detect_language("이진 탐색 알고리즘을 설명해 주세요").language == "Korean"
    assert detect_language("解释牛顿第二定律").language == "Chinese"
    assert detect_language("Simulate projectile motion with angle and velocity").language == "English"


def test_resolve_language_auto_and_non_latin_override():
    assert resolve_language("न्यूटन का नियम", "English").language == "Hindi"
    assert resolve_language("Explain Ohm's law", "Auto").language == "English"
    assert resolve_language("Explain Ohm's law", "Swahili").language == "Swahili"


def test_language_api_and_3d_sim_asset(client: TestClient):
    res = client.post("/api/detect-language", json={"text": "mujhe physics samjhao bhai"})
    assert res.status_code == 200
    assert res.json()["language"] == "Hinglish"

    rtl = client.post("/api/detect-language", json={"text": "اشرح الجاذبية"})
    assert rtl.status_code == 200
    assert rtl.json()["direction"] == "rtl"

    langs = client.get("/api/languages")
    assert langs.status_code == 200
    assert any(item["key"] == "auto" for item in langs.json())

    js3d = client.get("/static/jantra-3d-sims.js")
    assert js3d.status_code == 200
    assert "Jantra3D" in js3d.text
