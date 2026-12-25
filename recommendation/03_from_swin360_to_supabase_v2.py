# ==============================================================================
# SWIN360 → SUPABASE v2 (GỌN GÀNG, THỐNG NHẤT, AN TOÀN, HỖ TRỢ SONG SONG CORE_*)
# ==============================================================================
# Chạy trên Google Colab:
#   !pip install -q supabase pandas requests beautifulsoup4 lxml
#
# Secrets cần khai báo trong Colab (🔑 Secrets):
#   - SUPABASE_URL
#   - SUPABASE_SERVICE_ROLE_KEY
#
# Điểm nâng cấp so với bản v1:
#   1. Tương thích 100% với app hiện tại (vẫn ghi đúng các bảng cũ: course_list,
#      std_list, sched_list, attendance, preterm_fail, lecturer, std_inf, std_stt,
#      aca_trans, exemption).
#   2. Có công tắc SYNC_CORE_TABLES: bật True sau khi đã chạy SQL Bước 2 để tự động
#      đồng bộ sạch sang: terms, core_students, core_people, core_courses,
#      core_class_offerings, core_class_lecturers (tách riêng số giờ ": 36").
#   3. Chuẩn hóa kiểu số (int/float), ngày (YYYY-MM-DD), bỏ trùng lặp trước khi nạp.
#   4. KHÔNG xóa trắng bảng khi dữ liệu mới rỗng; ghi lịch sử vào bảng sync_log.
#   5. KHÔNG hardcode cookie hay mật khẩu.
# ==============================================================================

import re
import time
from datetime import datetime
from io import StringIO

import ipywidgets as widgets
import pandas as pd
import requests
from bs4 import BeautifulSoup
from google.colab import userdata
from IPython.display import clear_output, display
from supabase import Client, create_client

# ========================== CẤU HÌNH ==========================
SEASON_ORDER = ["Spring", "Summer", "Fall"]
SEASON_TO_MMM = {"Spring": "Jan", "Summer": "May", "Fall": "Sep"}
SEASON_TO_MONTH = {"Spring": 1, "Summer": 5, "Fall": 9}
YEARS = [str(y) for y in range(2022, 2031)]

# Giữ nguyên 'Không chia Half' cho bảng cũ để tương thích với Attendance / Roll Call
LEGACY_HALF = "Không chia Half"

# Đổi thành True SAU KHI bạn đã chạy 02_step2_core_schema_migration.sql trên Supabase
SYNC_CORE_TABLES = False

PLACEHOLDER_DATES = {"", "00/00/0000", "0000-00-00", "-", "--", "none", "nat", "nan"}
TARGET_STUDENT_STATUSES = (
    "SUT Completed and Waiting for graduation",
    "INTAKE COURSE",
    "DEFER",
    "Waiting for B2",
    "Intake Pre.Uni (GC)",
)

BAD_DATES: list[str] = []


# ==============================================================================
# 1. HÀM CHUẨN HÓA DỮ LIỆU (DÙNG CHUNG, THỐNG NHẤT MỌI BẢNG)
# ==============================================================================
def clean_text(value) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    s = str(value)
    s = re.sub(r"[\x00-\x1F\x7F]", "", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    if s.lower() in {"nan", "none", "nat"}:
        return ""
    return s


def null_if_empty(value):
    s = clean_text(value)
    return s if s != "" else None


def parse_float(value):
    s = clean_text(value).replace(",", ".")
    if s == "" or s in {"--", "-", "N/A", "n/a"}:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def parse_int(value, default=None):
    n = parse_float(value)
    if n is None:
        return default
    return int(n)


def parse_date_iso(value):
    s = clean_text(value)
    if s.lower() in PLACEHOLDER_DATES:
        return None
    parsed = pd.to_datetime(s, errors="coerce", dayfirst=True, format="mixed")
    if pd.isna(parsed):
        BAD_DATES.append(s)
        return None
    return parsed.strftime("%Y-%m-%d")


def parse_attendance_date(date_col: str, year: int):
    cleaned = re.sub(r"(_\d+)$", "", clean_text(date_col))
    parts = cleaned.split("/")
    if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
        day, month = int(parts[0]), int(parts[1])
        if 1 <= month <= 12 and 1 <= day <= 31:
            return f"{year}-{month:02d}-{day:02d}"
    return None


def make_term_code(season: str, year: int) -> str:
    return f"{SEASON_TO_MMM[season]}-{str(year)[-2:]}"


def make_sort_order(season: str, year: int) -> int:
    return year * 100 + SEASON_TO_MONTH[season]


def normalize_handle(raw: str):
    """'landh4: 36', 'LandH4 (18)', 'landh4@fe.edu.vn' → 'landh4'."""
    s = clean_text(raw).lower()
    if not s or s in {"-", "na", "n/a", "tba", "tbd", "none", "null"}:
        return None
    s = s.split("@", 1)[0]
    s = re.sub(r"\s*[:=(]\s*\d+.*$", "", s)
    s = re.sub(r"\s+-\s*\d+\s*$", "", s)
    s = re.sub(r"[^a-z0-9._-]", "", s)
    return s or None


def parse_lecturers_with_hours(raw_str: str) -> list[tuple[str, float | None]]:
    """Tách 'landh4: 36, ducndm5 (18)' → [('landh4', 36.0), ('ducndm5', 18.0)]."""
    seen: dict[str, float | None] = {}
    for token in re.split(r"[,;/|\n]+", clean_text(raw_str)):
        handle = normalize_handle(token)
        if not handle:
            continue
        m = re.search(r"[:=(]\s*(\d+(?:[.,]\d+)?)", token)
        hours = float(m.group(1).replace(",", ".")) if m else None
        if handle not in seen or (hours is not None and seen[handle] is None):
            seen[handle] = hours
    return list(seen.items())


def infer_major(subject_code: str):
    code = clean_text(subject_code).upper()
    if re.match(r"^(COS|SWE|ICT|INF|TNE)", code):
        return "CS"
    if re.match(r"^(BUS|ACC|FIN|ECO|MGT|MKT|SCM|HRM)", code):
        return "BUS"
    if re.match(r"^(MDA|PUB|JOU|ADV|COM|PRN)", code):
        return "MCMN"
    if re.match(r"^(DCO|DES|DDD|PHO)", code):
        return "DES"
    if code.startswith("VOV"):
        return "VOV"
    if re.match(r"^(ENG|GCED|GEN|SKL|EAP|FND)", code):
        return "GCED"
    return None


def decode_cf_email(cfemail: str) -> str:
    try:
        key = int(cfemail[:2], 16)
        return "".join(
            chr(int(cfemail[i : i + 2], 16) ^ key) for i in range(2, len(cfemail), 2)
        )
    except Exception:
        return ""


def extract_email(td) -> str:
    if td is None:
        return ""
    a_tag = td.find("a", class_="__cf_email__") or td.find(
        "a", attrs={"data-cfemail": True}
    )
    if a_tag and a_tag.get("data-cfemail"):
        decoded = decode_cf_email(a_tag["data-cfemail"])
        if "@" in decoded:
            return clean_text(decoded)
    text = clean_text(td.get_text())
    if text.lower() in {"[email protected]", "[email\xa0protected]"}:
        return ""
    return text


def clean_att_column(col: str) -> str:
    c = clean_text(col)
    match = re.search(r"(\d{1,2}/\d{1,2}(?:_\d+)?)", c)
    if match:
        return match.group(1)
    mapping = {
        "stt": "stt",
        "tên đăng nhập": "user",
        "mã": "std_id_vn",
        "tổng vắng": "total_absent",
        "% vắng": "percent_absent",
        "tổng": "total",
    }
    low = c.lower()
    for k, v in mapping.items():
        if k in low:
            return v
    return c


def build_terms(s1: str, y1: int, s2: str, y2: int) -> list[tuple[str, int]]:
    a = y1 * 3 + SEASON_ORDER.index(s1)
    b = y2 * 3 + SEASON_ORDER.index(s2)
    if b < a:
        return []
    out = []
    for k in range(a, b + 1):
        y, si = divmod(k, 3)
        out.append((SEASON_ORDER[si], y))
    return out


# ==============================================================================
# 2. GHI SUPABASE AN TOÀN (RETRY + BATCH + GHI SYNC_LOG)
# ==============================================================================
def write_sync_log(
    supabase: Client,
    table_name: str,
    rows_affected: int,
    status: str,
    message: str,
    season: str = None,
    year: int = None,
):
    try:
        supabase.table("sync_log").insert(
            {
                "semester": season,
                "year": year,
                "half": LEGACY_HALF if season else None,
                "table_name": table_name,
                "rows_affected": rows_affected,
                "status": status,
                "message": message[:400],
            }
        ).execute()
    except Exception:
        # Không làm hỏng tiến trình chính nếu sync_log chưa mở quyền ghi
        pass


def insert_batches(supabase: Client, table: str, records: list[dict], batch_size: int = 350) -> int:
    total = 0
    for i in range(0, len(records), batch_size):
        batch = records[i : i + batch_size]
        for attempt in range(1, 4):
            try:
                supabase.table(table).insert(batch).execute()
                total += len(batch)
                break
            except Exception as err:
                if attempt == 3:
                    raise err
                time.sleep(0.8 * attempt)
        time.sleep(0.1)
    return total


def upsert_batches(
    supabase: Client,
    table: str,
    records: list[dict],
    on_conflict: str,
    batch_size: int = 350,
) -> int:
    if not records:
        return 0
    total = 0
    for i in range(0, len(records), batch_size):
        batch = records[i : i + batch_size]
        for attempt in range(1, 4):
            try:
                supabase.table(table).upsert(batch, on_conflict=on_conflict).execute()
                total += len(batch)
                break
            except Exception as err:
                if attempt == 3:
                    raise err
                time.sleep(0.8 * attempt)
        time.sleep(0.1)
    return total


def safe_term_replace(supabase: Client, season: str, year: int, table: str, records: list[dict]) -> int:
    """Chỉ thay dữ liệu kỳ khi danh sách mới khác rỗng."""
    if not records:
        print(f"      ⚠️  {table:<14}: 0 dòng → giữ nguyên dữ liệu cũ")
        write_sync_log(supabase, table, 0, "skipped", "0 rows scraped", season, year)
        return 0
    try:
        supabase.table(table).delete().eq("semester", season).eq("year", year).execute()
        count = insert_batches(supabase, table, records)
        print(f"      ✅ {table:<14}: {count} dòng")
        write_sync_log(supabase, table, count, "success", "term_refresh", season, year)
        return count
    except Exception as err:
        print(f"      ❌ {table:<14}: {err}")
        write_sync_log(supabase, table, 0, "error", str(err), season, year)
        return 0


def safe_full_replace(supabase: Client, table: str, records: list[dict]) -> int:
    """Bảng full refresh: chỉ xóa khi danh sách mới hợp lệ & khác rỗng."""
    if not records:
        print(f"   ⚠️  {table:<14}: 0 dòng → giữ nguyên dữ liệu cũ")
        write_sync_log(supabase, table, 0, "skipped", "0 rows scraped")
        return 0
    try:
        supabase.table(table).delete().neq("id", 0).execute()
        count = insert_batches(supabase, table, records)
        print(f"   ✅ {table:<14}: {count} dòng (full refresh)")
        write_sync_log(supabase, table, count, "success", "full_refresh")
        return count
    except Exception as err:
        print(f"   ❌ {table:<14}: {err}")
        write_sync_log(supabase, table, 0, "error", str(err))
        return 0


# ==============================================================================
# 3. CÀO DỮ LIỆU TỪ SWIN360
# ==============================================================================
def http_get_soup(session: requests.Session, url: str, params=None, timeout: int = 20) -> BeautifulSoup:
    res = session.get(url, params=params, timeout=timeout)
    res.raise_for_status()
    return BeautifulSoup(res.text, "html.parser")


def parse_plan_page(soup: BeautifulSoup) -> list[dict]:
    slots, lec2 = [], []
    for tr in soup.find_all("tr"):
        tds = tr.find_all("td")
        if not tds:
            continue
        label = clean_text(tds[0].get_text()).lower()
        if label == "ngày tháng":
            for td in tds[1:]:
                m = re.search(r"\((S\d+)\)", td.get_text(" ", strip=True))
                slots.append(m.group(1) if m else "")
        elif label == "giảng viên 2":
            for td in tds[1:]:
                a = td.find("a")
                lec2.append(clean_text(a.get_text()) if a else "")

    form = soup.find("form", {"name": "edit_plan"})
    if not form:
        return []

    items = []
    for tr in form.find_all("tr"):
        date_inp = tr.find("input", {"name": re.compile(r"^date_\d+$")})
        if not date_inp:
            continue
        sid = date_inp["name"].split("_", 1)[1]
        first_td = tr.find("td")
        m_no = re.match(r"\s*(\d+)", first_td.get_text(" ", strip=True)) if first_td else None
        no = m_no.group(1) if m_no else str(len(items) + 1)

        def val(prefix: str) -> str:
            inp = tr.find("input", {"name": f"{prefix}_{sid}"})
            return clean_text(inp.get("value", "")) if inp else ""

        idx = len(items)
        items.append(
            {
                "no": no,
                "date": parse_date_iso(val("date")),
                "desc": null_if_empty(val("description")),
                "room": null_if_empty(val("room")),
                "teacher": null_if_empty(val("teacher")),
                "slot": null_if_empty(slots[idx]) if idx < len(slots) else None,
                "lecturer2": null_if_empty(lec2[idx]) if idx < len(lec2) else None,
            }
        )
    return items


def scrape_term(session: requests.Session, season: str, year: int, term_id: str, term_text: str):
    out = {"course": [], "students": [], "schedule": [], "attendance": [], "preterm": []}
    print(f"\n📘 === {term_text} (term_id={term_id}) ===")

    soup_list = http_get_soup(
        session,
        "https://swin360.swin.edu.vn/group/group_showlist.php",
        params={
            "term_id": term_id,
            "number_class": "1000",
            "block_id": "",
            "department_id": "",
            "course_id": "",
            "group_name": "",
            "group_status": "",
        },
    )
    table = soup_list.find("table", {"id": "id"}) or soup_list.find("table", class_="sortable")
    if not table:
        print("   ❌ Không tìm thấy bảng lớp, bỏ qua kỳ này.")
        return None

    rows = table.find("tbody").find_all("tr") if table.find("tbody") else table.find_all("tr")[1:]
    class_entries: list[tuple[str, str]] = []
    seen_classes: set[str] = set()

    for row in rows:
        tds = row.find_all("td")
        if len(tds) < 12:
            continue
        a_tag = tds[1].find("a")
        if not a_tag or not a_tag.get("href"):
            continue
        m = re.search(r"id=(\d+)", a_tag["href"])
        if not m:
            continue
        gid = m.group(1)
        class_name = clean_text(a_tag.get_text())
        if not class_name or class_name.upper() in seen_classes:
            continue
        seen_classes.add(class_name.upper())
        class_entries.append((gid, class_name))

        out["course"].append(
            {
                "semester": season,
                "year": year,
                "half": LEGACY_HALF,
                "stt": parse_int(tds[0].get_text()),
                "class_name": class_name,
                "subject_code": null_if_empty(tds[2].get_text().upper()),
                "subject_name": null_if_empty(tds[3].get_text()),
                "block": null_if_empty(tds[4].get_text()),
                "blended": null_if_empty(tds[5].get_text()),
                "slot": null_if_empty(tds[6].get_text()),
                "lecturers": null_if_empty(tds[7].get_text()),
                "number_of_student": parse_int(tds[8].get_text(), default=0),
                "fail": parse_int(tds[9].get_text(), default=0),
                "start_day": parse_date_iso(tds[10].get_text()),
                "end_day": parse_date_iso(tds[11].get_text()),
                "action": null_if_empty(tds[12].get_text(" || ", strip=True)) if len(tds) > 12 else None,
            }
        )
    print(f"   • {len(class_entries)} lớp duy nhất")

    # Preterm fail (lấy kỳ liền trước trong dropdown)
    try:
        report_url = "https://swin360.swin.edu.vn/report/report_relearn.php"
        soup_rep = http_get_soup(session, report_url, timeout=15)
        sel = soup_rep.find("select", {"name": "term_id"})
        opts = [
            (o.get("value"), clean_text(o.get_text()))
            for o in sel.find_all("option")
            if o.get("value") and o.get("value") != "all"
        ] if sel else []
        prev_id, prev_name = None, None
        for i, (val, text) in enumerate(opts):
            if text == term_text and i > 0:
                prev_id, prev_name = opts[i - 1]
                break
        if prev_id:
            soup_fail = http_get_soup(
                session, report_url, params={"term_id": prev_id, "btnSubmit": "View"}, timeout=20
            )
            t_fail = soup_fail.find("table", {"id": "TBL"}) or soup_fail.find("table", class_="sortable")
            if t_fail:
                rows_f = t_fail.find("tbody").find_all("tr") if t_fail.find("tbody") else t_fail.find_all("tr")[1:]
                for row in rows_f:
                    tds = row.find_all("td")
                    if len(tds) < 12:
                        continue
                    out["preterm"].append(
                        {
                            "semester": season,
                            "year": year,
                            "half": LEGACY_HALF,
                            "preterm": prev_name,
                            "stt": parse_int(tds[0].get_text()),
                            "student_name": null_if_empty(tds[1].get_text()),
                            "student_code": null_if_empty(tds[2].get_text().upper()),
                            "group_name": null_if_empty(tds[3].get_text()),
                            "subject_name": null_if_empty(tds[4].get_text()),
                            "subject_code": null_if_empty(tds[5].get_text().upper()),
                            "grade": null_if_empty(tds[6].get_text()),
                            "status": null_if_empty(tds[7].get_text()),
                            "percent_of_absences": null_if_empty(tds[8].get_text()),
                            "start_date": parse_date_iso(tds[9].get_text()),
                            "end_date": parse_date_iso(tds[10].get_text()),
                            "class_status": null_if_empty(tds[11].get_text()),
                        }
                    )
        print(f"   • Preterm fail: {len(out['preterm'])} dòng")
    except Exception as err:
        print(f"   ⚠️ Preterm lỗi: {err}")

    # Chi tiết từng lớp
    exclude_att = {
        "semester", "year", "half", "class", "stt", "user", "std_id_vn", "name",
        "total_absent", "percent_absent", "total", "tổng vắng", "% vắng", "tổng",
    }

    for idx, (group_id, fallback_name) in enumerate(class_entries, 1):
        try:
            soup_main = http_get_soup(
                session, f"https://swin360.swin.edu.vn/group/group_add.php?id={group_id}", timeout=12
            )
            gi = soup_main.find("input", {"name": "group_name"})
            group_name = clean_text(gi.get("value", "")) if gi else fallback_name

            # Students
            soup_m = http_get_soup(
                session, f"https://swin360.swin.edu.vn/group/member_tab.php?id={group_id}", timeout=12
            )
            t_mem = soup_m.find("table", {"id": "member_list"}) or soup_m.find("table")
            n_std = 0
            if t_mem:
                for row in t_mem.find_all("tr"):
                    if row.find_all("th"):
                        continue
                    cols = [clean_text(td.get_text()) for td in row.find_all("td")]
                    if len(cols) < 7:
                        continue
                    if cols[0].upper() in {"STT", "NO", "NO."} or "TÊN ĐĂNG NHẬP" in cols[1].upper():
                        continue
                    out["students"].append(
                        {
                            "semester": season,
                            "year": year,
                            "half": LEGACY_HALF,
                            "class": group_name,
                            "user": cols[1].lower(),
                            "std_id_vn": null_if_empty(cols[2].upper()),
                            "std_id_aus": null_if_empty(cols[3]),
                            "name": null_if_empty(cols[4]),
                            "joint_date": parse_date_iso(cols[5]),
                            "status": null_if_empty(cols[6]),
                            "fee": null_if_empty(cols[7]) if len(cols) > 7 else None,
                        }
                    )
                    n_std += 1

            # Schedule
            soup_p = http_get_soup(
                session, f"https://swin360.swin.edu.vn/group/plan_tab.php?id={group_id}", timeout=12
            )
            n_ses = 0
            for item in parse_plan_page(soup_p):
                out["schedule"].append(
                    {
                        "semester": season,
                        "year": year,
                        "half": LEGACY_HALF,
                        "class": group_name,
                        "lec_sequence": item["no"],
                        "desc": item["desc"],
                        "date": item["date"],
                        "slot": item["slot"],
                        "lecturer1": item["teacher"],
                        "lecturer2": item["lecturer2"],
                        "room": item["room"],
                    }
                )
                n_ses += 1

            # Attendance (dạng long, sạch ngày YYYY-MM-DD)
            n_att = 0
            try:
                res_att = session.get(
                    f"https://swin360.swin.edu.vn/attendance/view_tab.php?show=1&group={group_id}",
                    timeout=15,
                )
                dfs = pd.read_html(StringIO(res_att.text))
                if dfs:
                    df_att = max(dfs, key=lambda x: x.shape[1])
                    if isinstance(df_att.columns, pd.MultiIndex):
                        df_att.columns = [
                            "_".join(str(c).strip() for c in col if str(c) != "nan").strip("_")
                            for col in df_att.columns
                        ]
                    df_att.columns = [clean_att_column(str(c)) for c in df_att.columns]
                    user_col = next((c for c in df_att.columns if c.lower() in {"user", "tên đăng nhập"}), None)
                    name_col = next((c for c in df_att.columns if c.lower() in {"name", "họ tên", "full_name"}), None)
                    code_col = next((c for c in df_att.columns if "std_id" in c.lower() or c.lower() == "mã"), None)
                    date_cols = [
                        c
                        for c in df_att.columns
                        if c.lower() not in exclude_att and ("/" in c or re.search(r"\d{1,2}[/-]\d{1,2}", c))
                    ]
                    for _, r in df_att.iterrows():
                        u_val = clean_text(r.get(user_col)) if user_col else ""
                        if u_val.upper() in {"", "STT", "TÊN ĐĂNG NHẬP", "NO", "NO."}:
                            continue
                        base = {
                            "semester": season,
                            "year": year,
                            "half": LEGACY_HALF,
                            "class": group_name,
                            "user": u_val.lower(),
                            "std_id_vn": null_if_empty(clean_text(r.get(code_col)).upper()) if code_col else None,
                            "name": null_if_empty(r.get(name_col)) if name_col else None,
                        }
                        for dcol in date_cols:
                            status_val = clean_text(r.get(dcol))
                            if not status_val:
                                continue
                            iso = parse_attendance_date(dcol, year)
                            if iso:
                                out["attendance"].append(
                                    {**base, "attendance_date": iso, "status": status_val, "note": None}
                                )
                                n_att += 1
            except Exception:
                print(f"      ⚠️ Lỗi điểm danh {group_name}")

            print(f"   [{idx}/{len(class_entries)}] ✅ {group_name}: {n_std} SV | {n_ses} buổi | {n_att} điểm danh")
        except Exception as err:
            print(f"   [{idx}/{len(class_entries)}] ❌ ID {group_id}: {err}")

    return out


def scrape_lecturer(session: requests.Session) -> list[dict]:
    seen: set[str] = set()
    rows_out: list[dict] = []
    soup = http_get_soup(session, "https://swin360.swin.edu.vn/lectuer/", timeout=15)
    t = soup.find("table")
    if not t:
        return rows_out
    for row in t.find_all("tr"):
        tds = row.find_all("td")
        if len(tds) < 10 or not clean_text(tds[0].get_text()).isdigit():
            continue
        handle = normalize_handle(tds[2].get_text())
        if not handle or handle in seen:
            continue
        seen.add(handle)
        cv_link = ""
        if len(tds) >= 14:
            a = tds[13].find("a")
            if a and a.get("href"):
                cv_link = a["href"]
                if not cv_link.startswith("http"):
                    cv_link = "https://swin360.swin.edu.vn/lectuer/" + cv_link.lstrip("/")
        rows_out.append(
            {
                "stt": parse_int(tds[0].get_text()),
                "full_name": null_if_empty(tds[1].get_text()),
                "local_user": handle,
                "email": null_if_empty(extract_email(tds[3])),
                "email_au": null_if_empty(extract_email(tds[4])),
                "email_fpt": null_if_empty(extract_email(tds[5])),
                "major": null_if_empty(tds[6].get_text()),
                "phone": null_if_empty(tds[7].get_text()),
                "title": null_if_empty(tds[8].get_text()),
                "academic_rank": null_if_empty(tds[9].get_text()),
                "rate": null_if_empty(tds[10].get_text()) if len(tds) > 10 else None,
                "fulltime_parttime": null_if_empty(tds[11].get_text()) if len(tds) > 11 else None,
                "total_teaching_hours": parse_float(tds[12].get_text()) if len(tds) > 12 else None,
                "cv": null_if_empty(cv_link or (tds[13].get_text() if len(tds) > 13 else "")),
                "action": null_if_empty(tds[14].get_text()) if len(tds) > 14 else None,
            }
        )
    print(f"   • Lecturer (đã lọc trùng): {len(rows_out)}")
    return rows_out


def scrape_std_inf(session: requests.Session) -> list[dict]:
    seen: set[str] = set()
    rows_out: list[dict] = []
    soup = http_get_soup(session, "https://swin360.swin.edu.vn/curriculum/student_list.php", timeout=25)
    t = soup.find("table")
    if not t:
        return rows_out
    rows = t.find("tbody").find_all("tr") if t.find("tbody") else t.find_all("tr")[1:]
    for row in rows:
        tds = row.find_all("td")
        if len(tds) < 15:
            continue
        code = clean_text(tds[2].get_text()).upper()
        if not code or code in seen:
            continue
        seen.add(code)
        rows_out.append(
            {
                "stt": parse_int(tds[0].get_text()),
                "student_code": code,
                "student_code_au": null_if_empty(tds[3].get_text()),
                "full_name": null_if_empty(tds[4].get_text()),
                "dob": parse_date_iso(tds[5].get_text()),
                "gender": null_if_empty(tds[6].get_text()),
                "scholarship": null_if_empty(tds[7].get_text()),
                "email": null_if_empty(extract_email(tds[8])),
                "curriculum": null_if_empty(tds[9].get_text()),
                "course": null_if_empty(tds[10].get_text()),
                "major": null_if_empty(tds[11].get_text()),
                "address": null_if_empty(tds[12].get_text()),
                "status": null_if_empty(tds[13].get_text()),
                "phone_student": null_if_empty(tds[14].get_text()),
                "phone_parent": null_if_empty(tds[15].get_text()) if len(tds) > 15 else None,
                "personal_email": null_if_empty(extract_email(tds[16])) if len(tds) > 16 else None,
                "parent_email1": null_if_empty(extract_email(tds[17])) if len(tds) > 17 else None,
                "ccid": null_if_empty(tds[18].get_text()) if len(tds) > 18 else None,
            }
        )
    print(f"   • Std. inf (đã lọc trùng): {len(rows_out)}")
    return rows_out


def scrape_std_stt(session: requests.Session) -> list[dict]:
    seen: set[str] = set()
    rows_out: list[dict] = []
    soup = http_get_soup(session, "https://swin360.swin.edu.vn/dropout/report_full_student.php", timeout=25)
    t = soup.find("table", {"id": "TBL"}) or soup.find("table", class_="sortable")
    if not t:
        return rows_out
    rows = t.find("tbody").find_all("tr") if t.find("tbody") else t.find_all("tr")[1:]
    for row in rows:
        tds = row.find_all("td")
        if len(tds) < 5:
            continue
        login_td = tds[1]
        login = clean_text(login_td.find("a").get_text() if login_td.find("a") else login_td.get_text()).lower()
        g = lambda i: clean_text(tds[i].get_text()) if len(tds) > i else ""
        code = g(3).upper()
        dedup_key = code or login
        if not dedup_key or dedup_key in seen:
            continue
        seen.add(dedup_key)
        rows_out.append(
            {
                "stt": parse_int(g(0)),
                "student_login": null_if_empty(login),
                "full_name": null_if_empty(g(2)),
                "student_code": null_if_empty(code),
                "student_code_au": null_if_empty(g(4)),
                "gender": null_if_empty(g(5)),
                "cccd": null_if_empty(g(6)),
                "dob": parse_date_iso(g(7)),
                "personal_email": null_if_empty(extract_email(tds[8]) if len(tds) > 8 else ""),
                "course_intake": null_if_empty(g(9)),
                "major_intake": null_if_empty(g(10)),
                "intake_gc": null_if_empty(g(11)),
                "intake": null_if_empty(g(12)),
                "intake_course": null_if_empty(g(13)),
                "change_status_term": null_if_empty(g(14)),
                "semester_return": null_if_empty(g(15)),
                "scholarship": null_if_empty(g(16)),
                "total_credit": parse_float(g(17)),
                "total_credit_complete": parse_float(g(18)),
                "semester_credit": parse_float(g(19)),
                "total_group": parse_int(g(20)),
                "semester_group": parse_int(g(21)),
                "status": null_if_empty(g(22)),
                "date_change": null_if_empty(g(23)),
                "description": null_if_empty(g(24)),
            }
        )
    print(f"   • Std. stt (đã lọc trùng): {len(rows_out)}")
    return rows_out


def scrape_aca_and_exemption(session: requests.Session, std_stt: list[dict], season: str, year: int):
    targets = [
        s
        for s in std_stt
        if s.get("student_login") and any(t in (s.get("status") or "") for t in TARGET_STUDENT_STATUSES)
    ]
    print(f"   • Sinh viên target: {len(targets)}")
    aca_rows, exm_rows = [], []

    for i, s in enumerate(targets, 1):
        user = s["student_login"]
        std_code = s.get("student_code") or ""
        std_name = s.get("full_name") or ""
        try:
            # Academic transcript
            soup = http_get_soup(
                session,
                f"https://swin360.swin.edu.vn/grade_view/grade_view_student_news.php?login={user}",
                timeout=20,
            )
            current_cat, n_aca = "UNKNOWN", 0
            for table in soup.find_all("table"):
                for row in table.find_all("tr"):
                    cells = row.find_all(["td", "th"])
                    if not cells:
                        continue
                    texts = [clean_text(c.get_text()) for c in cells]
                    first = texts[0].upper()
                    joined = " ".join(texts).upper()
                    if first in {"CORE", "MAJOR", "ELECTIVE", "GC"}:
                        for cat in ("CORE", "MAJOR", "ELECTIVE", "GC"):
                            if cat in joined:
                                current_cat = cat
                                break
                        continue
                    if any(h in first for h in ("NO.", "UNIT CODE", "UNIT NAME", "CREDIT", "MARK", "STATUS")):
                        continue
                    if len(texts) < 5:
                        continue
                    unit_code, unit_name = texts[1].upper(), texts[2]
                    if not unit_code or unit_code in {"UNIT CODE", "NAN", "--"}:
                        if not unit_name:
                            continue
                    aca_rows.append(
                        {
                            "semester": season,
                            "year": year,
                            "half": LEGACY_HALF,
                            "user": user,
                            "std_id_vn": null_if_empty(std_code),
                            "name": null_if_empty(std_name),
                            "category": current_cat,
                            "no": null_if_empty(texts[0]),
                            "unit_code": null_if_empty(unit_code),
                            "unit_name": null_if_empty(unit_name),
                            "credit_points": null_if_empty(texts[3]),
                            "mark": null_if_empty(texts[4]),
                            "status": null_if_empty(texts[5]) if len(texts) > 5 else None,
                            "subject_semester": null_if_empty(texts[6]) if len(texts) > 6 else None,
                            "no_of_enrollment": null_if_empty(texts[7]) if len(texts) > 7 else None,
                        }
                    )
                    n_aca += 1

            # Exemption
            soup_ex = http_get_soup(
                session,
                f"https://swin360.swin.edu.vn/grade_view/mien_giam.php?user_login={user}",
                timeout=15,
            )
            n_ex = 0
            for table in soup_ex.find_all("table"):
                rows = table.find_all("tr")
                if len(rows) < 2:
                    continue
                header = [clean_text(c.get_text()).lower() for c in rows[0].find_all(["th", "td"])]

                def find_idx(keywords, default):
                    for kw in keywords:
                        for j, h in enumerate(header):
                            if kw in h:
                                return j
                    return default

                i_stt = find_idx(["#", "stt", "no.", "no"], 0)
                i_code = find_idx(["mã môn", "unit code", "subject code", "mã học phần", "code"], 1)
                i_name = find_idx(["tên môn", "subject name", "unit name", "tên học phần", "name"], 2)
                i_cred = find_idx(["số tín chỉ", "credit", "tín chỉ", "số tc", "tc"], 3)
                i_note = find_idx(["ghi chú", "note", "ghi chu", "lý do", "remark"], 4)

                for row in rows[1:]:
                    cells = row.find_all(["td", "th"])
                    if len(cells) < 3:
                        continue
                    texts = [clean_text(c.get_text()) for c in cells]
                    if texts[0].upper() in {"#", "STT", "NO", "NO.", "SUBJECT CODE", "UNIT CODE", "MÃ MÔN"}:
                        continue
                    g = lambda j: texts[j] if j < len(texts) else ""
                    code, name = g(i_code), g(i_name)
                    if not code and not name:
                        continue
                    exm_rows.append(
                        {
                            "semester": season,
                            "year": year,
                            "half": LEGACY_HALF,
                            "no": parse_int(g(i_stt), default=n_ex + 1),
                            "user": user,
                            "user_code": null_if_empty(std_code),
                            "subject_code": null_if_empty(code.upper()),
                            "subject_name": null_if_empty(name),
                            "number_credit": parse_float(g(i_cred)),
                            "note": null_if_empty(g(i_note)),
                        }
                    )
                    n_ex += 1

            print(f"   [{i}/{len(targets)}] ✅ {user}: {n_aca} môn | Exemption: {n_ex}")
            if i % 10 == 0:
                time.sleep(0.4)
        except Exception as err:
            print(f"   [{i}/{len(targets)}] ❌ {user}: {err}")

    return aca_rows, exm_rows


# ==============================================================================
# 4. ĐỒNG BỘ SANG BỘ KHUNG LÕI core_* (KHI SYNC_CORE_TABLES = True)
# ==============================================================================
def sync_core_layer(
    supabase: Client,
    term_map_ids: dict[str, str],
    scraped_terms: dict[tuple[str, int], dict],
    lecturer_rows: list[dict],
    std_inf_rows: list[dict],
    std_stt_rows: list[dict],
):
    print("\n✨ === ĐỒNG BỘ SANG CORE_* ===")

    # 1. terms
    term_records = []
    for (season, year), _ in scraped_terms.items():
        label = f"{season}{year}"
        term_records.append(
            {
                "term_code": make_term_code(season, year),
                "semester": season,
                "year": year,
                "term_label": label,
                "sort_order": make_sort_order(season, year),
                "swin360_term_id": term_map_ids.get(label),
            }
        )
    print(f"   ✅ terms                : {upsert_batches(supabase, 'terms', term_records, 'term_code')}")

    # 2. core_students (gộp std_stt + std_inf)
    inf_by_code = {r["student_code"]: r for r in std_inf_rows if r.get("student_code")}
    stt_by_code = {r["student_code"]: r for r in std_stt_rows if r.get("student_code")}
    all_codes = sorted(set(inf_by_code) | set(stt_by_code))
    login_counts: dict[str, int] = {}
    for code in all_codes:
        lg = (stt_by_code.get(code) or {}).get("student_login")
        if lg:
            login_counts[lg] = login_counts.get(lg, 0) + 1

    core_students = []
    for code in all_codes:
        s = stt_by_code.get(code, {})
        i = inf_by_code.get(code, {})
        lg = s.get("student_login")
        core_students.append(
            {
                "student_code": code,
                "student_login": lg if (lg and login_counts.get(lg) == 1) else None,
                "student_code_au": s.get("student_code_au") or i.get("student_code_au"),
                "full_name": s.get("full_name") or i.get("full_name"),
                "dob": s.get("dob") or i.get("dob"),
                "gender": s.get("gender") or i.get("gender"),
                "cccd": s.get("cccd") or i.get("ccid"),
                "email_fpt": i.get("email"),
                "personal_email": s.get("personal_email") or i.get("personal_email"),
                "phone_student": i.get("phone_student"),
                "phone_parent": i.get("phone_parent"),
                "parent_email": i.get("parent_email1"),
                "address": i.get("address"),
                "curriculum": i.get("curriculum"),
                "course_intake": s.get("course_intake") or i.get("course"),
                "major_intake": s.get("major_intake") or i.get("major"),
                "intake": s.get("intake"),
                "intake_course": s.get("intake_course"),
                "intake_gc": s.get("intake_gc"),
                "scholarship": s.get("scholarship") or i.get("scholarship"),
                "status": s.get("status") or i.get("status"),
                "change_status_term": s.get("change_status_term"),
                "semester_return": s.get("semester_return"),
                "date_change": s.get("date_change"),
                "total_credit": s.get("total_credit"),
                "total_credit_complete": s.get("total_credit_complete"),
                "semester_credit": s.get("semester_credit"),
                "total_group": s.get("total_group"),
                "semester_group": s.get("semester_group"),
                "description": s.get("description"),
            }
        )
    print(f"   ✅ core_students        : {upsert_batches(supabase, 'core_students', core_students, 'student_code')}")

    # 3. core_people (từ lecturer + mọi handle xuất hiện trong course_list)
    people_map: dict[str, dict] = {}
    for l in lecturer_rows:
        h = l["local_user"]
        people_map[h] = {
            "handle": h,
            "full_name": l.get("full_name") or h,
            "email_primary": l.get("email") or l.get("email_fpt"),
            "email_fpt": l.get("email_fpt"),
            "email_swin": l.get("email_au"),
            "major": l.get("major"),
            "phone": l.get("phone"),
            "title": l.get("title"),
            "academic_rank": l.get("academic_rank"),
            "rate": l.get("rate"),
            "employment_type": l.get("fulltime_parttime"),
            "total_teaching_hours": l.get("total_teaching_hours"),
            "cv_url": l.get("cv"),
            "is_lecturer": True,
        }

    courses_map: dict[str, dict] = {}
    offerings_rows: list[dict] = []
    class_lec_pairs: list[tuple[str, str, str, float | None]] = []

    for (season, year), payload in scraped_terms.items():
        tcode = make_term_code(season, year)
        for c in payload["course"]:
            scode = c.get("subject_code")
            if scode:
                courses_map[scode] = {
                    "subject_code": scode,
                    "subject_name": c.get("subject_name") or scode,
                    "major": infer_major(scode),
                }
            offerings_rows.append(
                {
                    "term_code": tcode,
                    "class_name": c["class_name"],
                    "subject_code": scode,
                    "block": c.get("block"),
                    "blended": c.get("blended"),
                    "slot": c.get("slot"),
                    "number_of_student": c.get("number_of_student") or 0,
                    "fail_count": c.get("fail") or 0,
                    "start_day": c.get("start_day"),
                    "end_day": c.get("end_day"),
                }
            )
            for handle, hours in parse_lecturers_with_hours(c.get("lecturers") or ""):
                if handle not in people_map:
                    people_map[handle] = {"handle": handle, "full_name": handle, "is_lecturer": True}
                class_lec_pairs.append((tcode, c["class_name"], handle, hours))

    print(f"   ✅ core_people          : {upsert_batches(supabase, 'core_people', list(people_map.values()), 'handle')}")
    print(f"   ✅ core_courses         : {upsert_batches(supabase, 'core_courses', list(courses_map.values()), 'subject_code')}")
    print(f"   ✅ core_class_offerings : {upsert_batches(supabase, 'core_class_offerings', offerings_rows, 'term_code,class_name')}")

    # 4. core_class_lecturers (map offering_id từ DB theo từng kỳ)
    offering_id_map: dict[tuple[str, str], str] = {}
    for (season, year), _ in scraped_terms.items():
        tcode = make_term_code(season, year)
        res = (
            supabase.table("core_class_offerings")
            .select("id, term_code, class_name")
            .eq("term_code", tcode)
            .execute()
        )
        for row in res.data or []:
            offering_id_map[(row["term_code"], row["class_name"])] = row["id"]

    join_records = []
    seen_pairs: set[tuple[str, str]] = set()
    for tcode, cname, handle, hours in class_lec_pairs:
        oid = offering_id_map.get((tcode, cname))
        if not oid or (oid, handle) in seen_pairs:
            continue
        seen_pairs.add((oid, handle))
        join_records.append(
            {
                "offering_id": oid,
                "lecturer_handle": handle,
                "allocated_hours": hours,
            }
        )
    print(f"   ✅ core_class_lecturers : {upsert_batches(supabase, 'core_class_lecturers', join_records, 'offering_id,lecturer_handle')}")


# ==============================================================================
# 5. GIAO DIỆN COLAB
# ==============================================================================
cookie_input = widgets.Password(
    value="",
    placeholder="Dán giá trị PHPSESSID đang hoạt động...",
    description="PHPSESSID:",
    style={"description_width": "initial"},
    layout=widgets.Layout(width="90%"),
)
from_season = widgets.Dropdown(options=SEASON_ORDER, value="Spring", description="Từ kỳ:", layout=widgets.Layout(width="30%"))
from_year = widgets.Dropdown(options=YEARS, value="2026", description="Năm:", layout=widgets.Layout(width="25%"))
to_season = widgets.Dropdown(options=SEASON_ORDER, value="Fall", description="Đến kỳ:", layout=widgets.Layout(width="30%"))
to_year = widgets.Dropdown(options=YEARS, value="2026", description="Năm:", layout=widgets.Layout(width="25%"))
sync_core_chk = widgets.Checkbox(
    value=SYNC_CORE_TABLES,
    description="Đồng bộ thêm sang bộ bảng core_* (bật sau khi đã chạy SQL Bước 2)",
    indent=False,
)
submit_btn = widgets.Button(
    description="🚀 CÀO + ĐỒNG BỘ SUPABASE (v2)",
    button_style="success",
    layout=widgets.Layout(width="360px", height="40px"),
)
output_area = widgets.Output()


def on_submit(_b):
    with output_area:
        clear_output()
        BAD_DATES.clear()

        phpsessid = cookie_input.value.strip()
        if "=" in phpsessid:
            m = re.search(r"PHPSESSID=([^;\s]+)", phpsessid)
            phpsessid = m.group(1) if m else phpsessid
        if not phpsessid:
            print("⚠️ Vui lòng nhập PHPSESSID!")
            return

        terms = build_terms(from_season.value, int(from_year.value), to_season.value, int(to_year.value))
        if not terms:
            print("⚠️ Mốc 'Đến' phải bằng hoặc sau mốc 'Từ'!")
            return
        latest_season, latest_year = terms[-1]

        url = userdata.get("SUPABASE_URL")
        key = userdata.get("SUPABASE_SERVICE_ROLE_KEY")
        if not url or not key:
            print("❌ Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong Colab Secrets.")
            return

        supabase: Client = create_client(url, key)
        session = requests.Session()
        session.cookies.update({"PHPSESSID": phpsessid})
        session.headers.update(
            {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                "Accept-Language": "en-US,en;q=0.9,vi;q=0.8",
            }
        )

        # Lấy bảng term_id từ swin360
        try:
            soup_init = http_get_soup(session, "https://swin360.swin.edu.vn/group/group_showlist.php", timeout=15)
            sel = soup_init.find("select", {"name": "term_id"})
            term_map_ids = {
                clean_text(o.get_text()): o.get("value")
                for o in sel.find_all("option")
                if o.get("value")
            } if sel else {}
        except Exception as err:
            print(f"❌ Không kết nối được swin360: {err}")
            return

        if not term_map_ids:
            print("❌ Không lấy được danh sách kỳ. Kiểm tra lại PHPSESSID.")
            return

        # 1. Cào & push từng kỳ (bảng legacy)
        print("🔥 === PHẦN 1: ĐỒNG BỘ THEO KỲ ===")
        scraped_terms: dict[tuple[str, int], dict] = {}
        for season, year in terms:
            label = f"{season}{year}"
            if label not in term_map_ids:
                print(f"\n⚠️ Bỏ qua {label}: swin360 không có kỳ này")
                continue
            data = scrape_term(session, season, year, term_map_ids[label], label)
            if not data:
                continue
            scraped_terms[(season, year)] = data

            print(f"   🔄 Push {label}...")
            safe_term_replace(supabase, season, year, "course_list", data["course"])
            safe_term_replace(supabase, season, year, "std_list", data["students"])
            safe_term_replace(supabase, season, year, "sched_list", data["schedule"])
            safe_term_replace(supabase, season, year, "preterm_fail", data["preterm"])
            safe_term_replace(supabase, season, year, "attendance", data["attendance"])

        # 2. Cào 1 lần (master + transcript/exemption)
        print("\n🔥 === PHẦN 2: CÀO MASTER & BẢNG ĐIỂM ===")
        lecturer_rows = scrape_lecturer(session)
        std_inf_rows = scrape_std_inf(session)
        std_stt_rows = scrape_std_stt(session)
        aca_rows, exm_rows = scrape_aca_and_exemption(session, std_stt_rows, latest_season, latest_year)

        print("\n🔥 === PHẦN 3: CẬP NHẬT BẢNG MASTER (LEGACY) ===")
        safe_full_replace(supabase, "lecturer", lecturer_rows)
        safe_full_replace(supabase, "std_inf", std_inf_rows)
        safe_full_replace(supabase, "std_stt", std_stt_rows)
        safe_full_replace(supabase, "aca_trans", aca_rows)
        safe_full_replace(supabase, "exemption", exm_rows)

        # 3. Đồng bộ tùy chọn sang bộ bảng core_*
        if sync_core_chk.value:
            sync_core_layer(supabase, term_map_ids, scraped_terms, lecturer_rows, std_inf_rows, std_stt_rows)

        print("\n" + "=" * 56)
        print(f"🎉 HOÀN THÀNH lúc {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        if BAD_DATES:
            uniq = sorted(set(BAD_DATES))
            print(f"⚠️ {len(BAD_DATES)} chuỗi ngày không đọc được (ghi NULL): {uniq[:10]}")


submit_btn.on_click(on_submit)
display(cookie_input)
display(widgets.HBox([from_season, from_year]))
display(widgets.HBox([to_season, to_year]))
display(sync_core_chk)
display(submit_btn)
display(output_area)
