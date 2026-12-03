from __future__ import annotations

import base64
import hashlib
import hmac
import io
import json
import os
import re
import sqlite3
import time
from datetime import datetime, timezone
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import streamlit as st
from PIL import Image, ImageOps

st.set_page_config(page_title="NEXORA // STREET OPS", page_icon="🏁", layout="wide", initial_sidebar_state="collapsed")

APP_DIR = Path(__file__).resolve().parent
ASSET_DIR = APP_DIR / "assets"
GAME_DIR = APP_DIR / "game"
DATA_DIR = APP_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)
LOCAL_DB = DATA_DIR / "nexora_local.sqlite3"
MAX_AVATAR_BYTES = 3 * 1024 * 1024
PBKDF2_ROUNDS = 310_000

CAR_OPTIONS = {
    "Spectre X · Dengeli süper otomobil": "spectre",
    "Aero GT · Yüksek son hız": "gt",
    "Vandal R · Güçlü hızlanma": "muscle",
    "Rally-X · Keskin yol tutuşu": "rally",
}
WEAPON_OPTIONS = {
    "Strike-5 · Taarruz tüfeği": "rifle",
    "Vantage DMR · Keskin nişancı": "marksman",
    "Breach-12 · Pompalı": "shotgun",
    "Titan LMG · Ağır makineli": "lmg",
    "Sidekick 9 · Tabanca": "pistol",
}


def read_setting(name: str, default: str = "") -> str:
    """Read Streamlit secrets first, then environment variables."""
    try:
        value = st.secrets.get(name, None)
        if value is not None:
            return str(value).strip()
    except Exception:
        pass
    return str(os.getenv(name, default)).strip()


SUPABASE_URL = read_setting("SUPABASE_URL")
SUPABASE_KEY = read_setting("SUPABASE_PUBLISHABLE_KEY") or read_setting("SUPABASE_ANON_KEY")
SUPABASE_READY = bool(SUPABASE_URL and SUPABASE_KEY)


def db_connect() -> sqlite3.Connection:
    conn = sqlite3.connect(LOCAL_DB, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


@contextmanager
def db_session():
    conn = db_connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_local_db() -> None:
    with db_session() as conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS players_local (
                username TEXT PRIMARY KEY COLLATE NOCASE,
                password_salt BLOB NOT NULL,
                password_hash BLOB NOT NULL,
                avatar_webp BLOB,
                created_at TEXT NOT NULL,
                games_started INTEGER NOT NULL DEFAULT 0
            )"""
        )
        conn.commit()


def normalize_username(raw: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_]", "", str(raw or "")).lower()[:20]


def prepare_avatar(uploaded_file: Any) -> bytes | None:
    if uploaded_file is None:
        return None
    raw = uploaded_file.getvalue()
    if not raw:
        return None
    if len(raw) > MAX_AVATAR_BYTES:
        raise ValueError("Profil fotoğrafı en fazla 3 MB olabilir.")
    try:
        with Image.open(io.BytesIO(raw)) as source:
            image = ImageOps.exif_transpose(source).convert("RGB")
            image.thumbnail((512, 512), Image.Resampling.LANCZOS)
            output = io.BytesIO()
            image.save(output, format="WEBP", quality=84, method=6)
            return output.getvalue()
    except Exception as exc:
        raise ValueError("Bu fotoğraf açılamadı. JPG, PNG veya WEBP deneyebilirsin.") from exc


def create_local_account(username: str, password: str, avatar: bytes | None) -> None:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ROUNDS)
    with db_session() as conn:
        conn.execute(
            "INSERT INTO players_local(username,password_salt,password_hash,avatar_webp,created_at) VALUES(?,?,?,?,?)",
            (username, salt, digest, avatar, datetime.now(timezone.utc).isoformat()),
        )
        conn.commit()


def verify_local_account(username: str, password: str) -> bool:
    with db_session() as conn:
        row = conn.execute(
            "SELECT password_salt,password_hash FROM players_local WHERE username=? COLLATE NOCASE",
            (username,),
        ).fetchone()
    if row is None:
        return False
    candidate = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), row["password_salt"], PBKDF2_ROUNDS)
    return hmac.compare_digest(candidate, row["password_hash"])


def local_profile(username: str) -> dict[str, Any] | None:
    with db_session() as conn:
        row = conn.execute(
            "SELECT username,avatar_webp,created_at,games_started FROM players_local WHERE username=? COLLATE NOCASE",
            (username,),
        ).fetchone()
    return dict(row) if row else None


def save_local_avatar(username: str, avatar: bytes) -> None:
    with db_session() as conn:
        conn.execute("UPDATE players_local SET avatar_webp=? WHERE username=? COLLATE NOCASE", (avatar, username))
        conn.commit()


def get_supabase_client():
    if not SUPABASE_READY:
        return None
    try:
        from supabase import create_client
    except ImportError as exc:
        raise RuntimeError("Supabase paketi kurulu değil. requirements.txt dosyasındaki bağımlılıkları yükle.") from exc
    client = create_client(SUPABASE_URL, SUPABASE_KEY)
    access = st.session_state.get("sb_access_token")
    refresh = st.session_state.get("sb_refresh_token")
    if access and refresh:
        try:
            response = client.auth.set_session(access, refresh)
            session = getattr(response, "session", None)
            if session:
                st.session_state.sb_access_token = session.access_token
                st.session_state.sb_refresh_token = session.refresh_token
        except Exception:
            st.session_state.pop("sb_access_token", None)
            st.session_state.pop("sb_refresh_token", None)
    return client


def synthetic_email(username: str) -> str:
    # Username-based login is mapped to a non-deliverable reserved example domain.
    return f"{username}@players.nexora-arena.example.com"


def save_supabase_session(user: Any, session: Any, username: str) -> None:
    if session is None:
        raise RuntimeError(
            "Hesap oluşturuldu fakat oturum açılamadı. Supabase panelinde Authentication → Providers → Email bölümünden "
            "Confirm email seçeneğini kapat, sonra tekrar giriş yap."
        )
    st.session_state.authenticated = True
    st.session_state.auth_backend = "supabase"
    st.session_state.username = username
    st.session_state.user_id = str(user.id)
    st.session_state.sb_access_token = session.access_token
    st.session_state.sb_refresh_token = session.refresh_token


def ensure_remote_profile(client: Any, user_id: str, username: str) -> dict[str, Any] | None:
    try:
        client.table("players").upsert(
            {"id": user_id, "username": username}, on_conflict="id"
        ).execute()
        response = client.table("players").select("id,username,avatar_url,created_at").eq("id", user_id).limit(1).execute()
        rows = getattr(response, "data", []) or []
        return rows[0] if rows else None
    except Exception as exc:
        st.session_state.remote_profile_error = str(exc)
        return None


def upload_remote_avatar(client: Any, user_id: str, avatar: bytes) -> str:
    path = f"{user_id}/profile.webp"
    client.storage.from_("avatars").upload(
        path=path,
        file=avatar,
        file_options={"content-type": "image/webp", "cache-control": "3600", "upsert": "true"},
    )
    public_url = client.storage.from_("avatars").get_public_url(path)
    if isinstance(public_url, dict):
        public_url = public_url.get("data", {}).get("publicUrl") or public_url.get("publicUrl") or ""
    public_url = str(public_url)
    client.table("players").update({"avatar_url": public_url}).eq("id", user_id).execute()
    return public_url


def init_session() -> None:
    defaults = {
        "authenticated": False,
        "auth_backend": "",
        "username": "",
        "user_id": "",
        "sb_access_token": "",
        "sb_refresh_token": "",
        "active_section": "ARENA",
    }
    for key, value in defaults.items():
        if key not in st.session_state:
            st.session_state[key] = value


def do_local_login(username: str, password: str) -> None:
    if verify_local_account(username, password):
        profile = local_profile(username)
        st.session_state.authenticated = True
        st.session_state.auth_backend = "local"
        st.session_state.username = profile["username"]
        st.session_state.user_id = "local:" + profile["username"].lower()
        st.rerun()
    st.error("Kullanıcı adı veya şifre hatalı.")


def do_remote_login(username: str, password: str) -> None:
    try:
        client = get_supabase_client()
        response = client.auth.sign_in_with_password({"email": synthetic_email(username), "password": password})
        user = response.user
        session = response.session
        save_supabase_session(user, session, username)
        ensure_remote_profile(client, str(user.id), username)
        st.rerun()
    except Exception as exc:
        st.error("Giriş yapılamadı. Kullanıcı adı/şifreyi ve Supabase ayarlarını kontrol et. Ayrıntı: " + str(exc)[:260])


def do_signup(username: str, password: str, avatar: bytes | None) -> None:
    if len(username) < 3 or not re.fullmatch(r"[a-z0-9_]{3,20}", username):
        st.error("Kullanıcı adı 3–20 karakter olmalı; İngilizce harf, rakam ve alt çizgi kullan.")
        return
    if len(password) < 8:
        st.error("Şifre en az 8 karakter olmalı.")
        return
    if SUPABASE_READY:
        try:
            client = get_supabase_client()
            response = client.auth.sign_up(
                {
                    "email": synthetic_email(username),
                    "password": password,
                    "options": {"data": {"username": username}},
                }
            )
            user = response.user
            session = response.session
            if user is None:
                raise RuntimeError("Supabase kayıt yanıtı kullanıcı içermedi.")
            save_supabase_session(user, session, username)
            ensure_remote_profile(client, str(user.id), username)
            if avatar:
                try:
                    url = upload_remote_avatar(client, str(user.id), avatar)
                    st.session_state.profile_avatar_url = url
                except Exception as avatar_exc:
                    st.session_state.avatar_upload_warning = str(avatar_exc)
            st.rerun()
        except Exception as exc:
            message = str(exc)
            if "players" in message.lower() or "relation" in message.lower():
                message += " · Supabase SQL kurulum dosyasını çalıştırdın mı?"
            st.error("Hesap oluşturulamadı: " + message[:360])
    else:
        try:
            create_local_account(username, password, avatar)
            st.success("Hesap hazır. Şimdi giriş sekmesinden kullanıcı adın ve şifrenle bağlan.")
        except sqlite3.IntegrityError:
            st.error("Bu kullanıcı adı zaten alınmış.")
        except Exception as exc:
            st.error("Hesap oluşturulamadı: " + str(exc)[:240])


def sign_out() -> None:
    for key in (
        "authenticated", "auth_backend", "username", "user_id", "sb_access_token", "sb_refresh_token",
        "profile_avatar_url", "avatar_upload_warning", "remote_profile_error",
    ):
        st.session_state.pop(key, None)
    st.session_state.authenticated = False
    st.rerun()


def current_profile() -> dict[str, Any]:
    username = st.session_state.get("username", "PILOT")
    if st.session_state.get("auth_backend") == "local":
        profile = local_profile(username) or {}
        profile["username"] = profile.get("username", username)
        return profile
    try:
        client = get_supabase_client()
        profile = ensure_remote_profile(client, st.session_state.user_id, username) or {}
        profile["username"] = profile.get("username", username)
        return profile
    except Exception:
        return {"username": username}


def build_game_html(config: dict[str, Any]) -> str:
    template = (GAME_DIR / "game.html").read_text(encoding="utf-8")
    css = (GAME_DIR / "game.css").read_text(encoding="utf-8")
    js = (GAME_DIR / "game.js").read_text(encoding="utf-8")
    payload = json.dumps(config, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return (
        template.replace("/*__GAME_CSS__*/", css)
        .replace("/*__GAME_CONFIG__*/", payload)
        .replace("/*__GAME_JS__*/", js)
    )


def image_assets_as_data_urls() -> dict[str, str]:
    result: dict[str, str] = {}
    for path in sorted(ASSET_DIR.glob("*.png")):
        encoded = base64.b64encode(path.read_bytes()).decode("ascii")
        result[path.stem] = "data:image/png;base64," + encoded
    return result


def render_auth() -> None:
    st.markdown(
        """<div class="login-hero"><div class="login-mark">N</div><div class="eyebrow">MULTIPLAYER STREET COMBAT</div>
        <h1>NEXORA <span>STREET OPS</span></h1><p>Motorunu çalıştır. Ekibini kur. Arenaya hükmet.</p>
        <div class="hero-tags"><span>◆ ARAÇ SAVAŞI</span><span>◆ SİLAH ARENASI</span><span>◆ CANLI SOHBET</span></div></div>""",
        unsafe_allow_html=True,
    )
    if SUPABASE_READY:
        st.caption("Hesap altyapısı: Supabase · Bulut profilleri ve çevrim içi oda etkinleştirilebilir.")
    else:
        st.caption("Yerel test modu açık. Kalıcı bulut hesapları ve çevrim içi oyun için Supabase bağlantısı eklenmeli.")
    login_tab, signup_tab = st.tabs(["GİRİŞ YAP", "YENİ HESAP OLUŞTUR"])
    with login_tab:
        with st.form("login_form", clear_on_submit=False):
            username = st.text_input("KULLANICI ADI", max_chars=20, placeholder="ornek_oyuncu")
            password = st.text_input("ŞİFRE", type="password", placeholder="Şifren")
            submitted = st.form_submit_button("ARENAYA GİR  →", use_container_width=True)
        if submitted:
            clean = normalize_username(username)
            if not clean or len(clean) < 3:
                st.error("Geçerli bir kullanıcı adı gir.")
            elif not password:
                st.error("Şifreni gir.")
            elif SUPABASE_READY:
                do_remote_login(clean, password)
            else:
                do_local_login(clean, password)
    with signup_tab:
        avatar_file = st.file_uploader("PROFİL FOTOĞRAFI · İSTEĞE BAĞLI", type=["png", "jpg", "jpeg", "webp"], key="signup_avatar")
        with st.form("signup_form", clear_on_submit=False):
            new_username = st.text_input("KULLANICI ADI", max_chars=20, placeholder="3–20 karakter")
            new_password = st.text_input("ŞİFRE", type="password", placeholder="En az 8 karakter")
            confirm_password = st.text_input("ŞİFRE TEKRARI", type="password", placeholder="Şifreyi tekrar yaz")
            create = st.form_submit_button("HESAP OLUŞTUR  +", use_container_width=True)
        if create:
            clean = normalize_username(new_username)
            if new_password != confirm_password:
                st.error("Şifreler eşleşmiyor.")
            else:
                try:
                    avatar = prepare_avatar(avatar_file)
                    do_signup(clean, new_password, avatar)
                except ValueError as exc:
                    st.error(str(exc))


def render_profile(profile: dict[str, Any]) -> None:
    st.markdown("## OYUNCU PROFİLİ")
    left, right = st.columns([1, 2], gap="large")
    with left:
        avatar_url = profile.get("avatar_url") or st.session_state.get("profile_avatar_url")
        avatar_data = profile.get("avatar_webp")
        if avatar_url:
            st.image(avatar_url, width=190)
        elif avatar_data:
            st.image(bytes(avatar_data), width=190)
        else:
            st.markdown("<div class='avatar-placeholder'>N</div>", unsafe_allow_html=True)
    with right:
        st.markdown(f"### {profile.get('username', st.session_state.username).upper()}")
        st.caption("NEXORA oyuncu hesabı")
        st.write("Hesap türü: " + ("Supabase bulut hesabı" if st.session_state.auth_backend == "supabase" else "Bu bilgisayarda yerel hesap"))
        if profile.get("created_at"):
            st.write("Kayıt tarihi: " + str(profile["created_at"])[:10])
        st.write("Profil fotoğrafın PC veya telefondan seçilebilir. Bulut hesabında fotoğraf diğer oturumlarda da görünür.")
    st.divider()
    uploaded = st.file_uploader("Yeni profil fotoğrafı seç", type=["png", "jpg", "jpeg", "webp"], key="profile_avatar_uploader")
    if uploaded is not None:
        try:
            preview = prepare_avatar(uploaded)
            st.image(preview, caption="Fotoğraf önizlemesi", width=170)
            if st.button("PROFİL FOTOĞRAFINI KAYDET", type="primary"):
                if st.session_state.auth_backend == "local":
                    save_local_avatar(st.session_state.username, preview)
                    st.success("Profil fotoğrafı kaydedildi.")
                    st.rerun()
                else:
                    try:
                        client = get_supabase_client()
                        url = upload_remote_avatar(client, st.session_state.user_id, preview)
                        st.session_state.profile_avatar_url = url
                        st.success("Profil fotoğrafı buluta kaydedildi.")
                        st.rerun()
                    except Exception as exc:
                        st.error("Fotoğraf yüklenemedi. Supabase avatars bucket ve policies ayarlarını kontrol et. " + str(exc)[:240])
        except ValueError as exc:
            st.error(str(exc))


def render_game(profile: dict[str, Any]) -> None:
    st.markdown("## STREET OPS ARENA")
    if not SUPABASE_READY:
        st.info("Bot arenası hazır. Çevrim içi oyuncular ve canlı sohbet için Supabase projesini bağla; kurulum adımları README_TR.md dosyasında.")
        mode = "Bot Arenası"
    elif st.session_state.auth_backend != "supabase":
        st.warning("Bu oturum yerel hesapla açıldı. Çevrim içi oynamak için Supabase bağlıyken oluşturulmuş bir bulut hesabıyla giriş yap.")
        mode = "Bot Arenası"
    else:
        mode = st.radio("OYUN MODU", ["Bot Arenası", "Çevrim İçi Arena"], horizontal=True, label_visibility="collapsed", key="game_mode")

    c1, c2, c3 = st.columns([1, 1, 1.25], gap="medium")
    with c1:
        selected_car_label = st.selectbox("GARAJ · ARAÇ", list(CAR_OPTIONS), key="selected_car")
    with c2:
        selected_weapon_label = st.selectbox("CEPHANELİK · SİLAH", list(WEAPON_OPTIONS), key="selected_weapon")
    with c3:
        room = st.text_input("ODA KODU · ARKADAŞLARINLA AYNI KODU KULLAN", value="NEON-01", max_chars=18, key="room_code")
    car_id = CAR_OPTIONS[selected_car_label]
    weapon_id = WEAPON_OPTIONS[selected_weapon_label]
    online = mode == "Çevrim İçi Arena" and st.session_state.auth_backend == "supabase" and SUPABASE_READY
    if online:
        st.success("Çevrim içi oda seçildi. Aynı Streamlit adresini ve oda kodunu kullanan giriş yapmış oyuncular birbirini görebilir.")
    else:
        st.caption("Bot antrenmanı · WASD sürüş/hareket · Fare ile nişan · Sol tık/Space ateş · E araçtan in/bin · Shift nitro · 1–5 silah değiştir.")

    config: dict[str, Any] = {
        "username": profile.get("username", st.session_state.username),
        "userId": st.session_state.user_id,
        "carId": car_id,
        "weaponId": weapon_id,
        "room": room or "NEON-01",
        "online": online,
        "assets": image_assets_as_data_urls(),
    }
    if online:
        config["supabase"] = {
            "url": SUPABASE_URL,
            "anonKey": SUPABASE_KEY,
            "accessToken": st.session_state.get("sb_access_token", ""),
            "refreshToken": st.session_state.get("sb_refresh_token", ""),
        }
    game_html = build_game_html(config)
    st.iframe(game_html, height=910, width="stretch")

    with st.expander("KONTROLLER VE OYUN BİLGİSİ"):
        st.markdown(
            """**PC:** WASD veya ok tuşlarıyla sür/hareket et. Fareyle nişan al, sol tık veya Space ile ateş et. `E` araca binip inmeni, `R` şarjör doldurmayı, `Shift` nitroyu sağlar. `1–5` silah değiştirir.

            **Mobil:** Sol dokunmatik joystick hareketi, sağ joystick nişanı, ATEŞ düğmesi ateşi kontrol eder. Araç ve doldurma düğmeleri de ekrandadır.

            **Çevrim içi:** Supabase Realtime kullanır. Aynı oda kodunda konum, atış ve sohbet olayları canlı gönderilir. Sohbet mesajları güvenlik için 240 karakterle sınırlıdır; `/help`, `/who` ve `/clear` komutları vardır."""
        )


def render_app() -> None:
    init_session()
    init_local_db()
    st.markdown(
        """<style>
        @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&display=swap');
        :root{--background-color:#080d13;--secondary-background-color:#101922;--text-color:#edf5f8;--primary-color:#39cdbd}
        .stApp{background:radial-gradient(ellipse at 48% -10%,#18313a 0%,#0b1219 42%,#080d13 76%);color:#edf5f8}
        [data-testid="stHeader"]{background:transparent}.block-container{max-width:1500px;padding-top:1.3rem;padding-bottom:2rem}
        h1,h2,h3{font-family:'Barlow Condensed',sans-serif!important;letter-spacing:1px;color:#eef8f8}
        p,div,span,label{font-family:Inter,system-ui,sans-serif}
        .login-hero{text-align:center;padding:24px 10px 18px;margin:4px auto 20px;max-width:750px}
        .login-mark{display:grid;place-items:center;margin:0 auto 13px;width:58px;height:58px;border:1px solid #4be0d0;color:#64f6e5;font:800 34px 'Barlow Condensed';transform:skew(-7deg);box-shadow:0 0 35px #36cbbb22,inset 0 0 22px #36cbbb22}
        .eyebrow{font:10px 'IBM Plex Mono';letter-spacing:3px;color:#73cfc3}.login-hero h1{font:800 clamp(34px,5vw,54px) 'Barlow Condensed'!important;letter-spacing:5px;margin:6px 0!important}.login-hero h1 span{color:#50daca}.login-hero p{color:#96aeb8;font-size:13px;letter-spacing:.4px}.hero-tags{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:17px}.hero-tags span{font:9px 'IBM Plex Mono';letter-spacing:1px;color:#b1c5c9;border:1px solid #2b4952;background:#0e1c23;padding:7px 10px;border-radius:4px}
        [data-testid="stTabs"] button{font:600 11px 'IBM Plex Mono';letter-spacing:1px;color:#94aab2}[data-testid="stTabs"] button[aria-selected="true"]{color:#60ead9;border-bottom-color:#42d3c5}
        [data-testid="stForm"]{background:#101a23;border:1px solid #29414c;border-radius:9px;padding:20px}
        [data-testid="stTextInput"] label,[data-testid="stFileUploader"] label,[data-testid="stSelectbox"] label,[data-testid="stRadio"] label{font:10px 'IBM Plex Mono';letter-spacing:1px;color:#92a9b2}
        [data-testid="stTextInput"] input{background:#081119;color:#f0f8f8;border:1px solid #2a414a;border-radius:5px}
        [data-testid="stTextInput"] input:focus{border-color:#48d8c9;box-shadow:0 0 0 1px #48d8c955}
        .stButton button,[data-testid="stFormSubmitButton"] button{background:linear-gradient(100deg,#167f7d,#26b3a6);color:white;border:1px solid #4ed9ca;border-radius:5px;font:600 11px 'IBM Plex Mono';letter-spacing:1px;min-height:42px}
        .stButton button:hover,[data-testid="stFormSubmitButton"] button:hover{background:linear-gradient(100deg,#209891,#37cabb);border-color:#82fff0}
        [data-testid="stAlert"]{border-radius:6px}[data-testid="stExpander"]{background:#0e1820;border:1px solid #223943;border-radius:7px}
        .avatar-placeholder{width:190px;height:190px;display:grid;place-items:center;background:linear-gradient(135deg,#102e35,#163d40);border:1px solid #42cbbd;border-radius:12px;color:#75f1e0;font:800 80px 'Barlow Condensed';box-shadow:0 12px 35px #0005}
        .app-top{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #29404a;padding:4px 0 13px;margin-bottom:18px}.app-brand{font:800 22px 'Barlow Condensed';letter-spacing:3px;color:#f2f8f8}.app-brand span{color:#4fe0d1}.app-user{font:10px 'IBM Plex Mono';color:#aac0c6;letter-spacing:1px}
        .stCaption{color:#8da4ad!important}
        iframe{border:0!important}
        </style>""",
        unsafe_allow_html=True,
    )
    if not st.session_state.authenticated:
        render_auth()
        return

    profile = current_profile()
    if st.session_state.auth_backend == "supabase" and st.session_state.get("remote_profile_error"):
        st.warning("Supabase profil tablosuna erişilemedi. Önce supabase/setup.sql dosyasını çalıştır.")
    if st.session_state.get("avatar_upload_warning"):
        st.warning("Hesap oluşturuldu fakat profil fotoğrafı yüklenemedi: " + st.session_state.avatar_upload_warning[:200])
        st.session_state.pop("avatar_upload_warning", None)

    header_left, header_right = st.columns([4, 1])
    with header_left:
        st.markdown("<div class='app-brand'>NEXORA <span>// STREET OPS</span></div>", unsafe_allow_html=True)
    with header_right:
        if st.button("ÇIKIŞ YAP", use_container_width=True):
            sign_out()
    section = st.radio("BÖLÜM", ["ARENA", "PROFİL"], horizontal=True, label_visibility="collapsed", key="active_section")
    if section == "PROFİL":
        render_profile(profile)
    else:
        render_game(profile)


render_app()
