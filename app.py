import csv
import io
import os
import sqlite3
from datetime import datetime
from flask import Flask, Response, jsonify, render_template, request

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("DB_PATH") or ("/tmp/placement.db" if os.environ.get("RENDER") else os.path.join(BASE_DIR, "placement.db"))
TPO_PIN = os.environ.get("TPO_PIN", "1234")

ALLOWED_TRANSITIONS = {
    "Applied": {"Interview", "Rejected", "Withdrawn"},
    "Interview": {"Selected", "Rejected", "Withdrawn"},
    "Selected": set(),
    "Rejected": set(),
    "Withdrawn": set(),
}

app = Flask(__name__)


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def compute_skill_match(student_skills: str, required_skills: str):
    req = [s.strip() for s in (required_skills or "").split(",") if s.strip()]
    req_map = {s.lower(): s for s in req}
    if not req_map:
        return 100.0, [], []
    stu_set = {s.strip().lower() for s in (student_skills or "").split(",") if s.strip()}
    matched = [orig for k, orig in req_map.items() if k in stu_set]
    missing = [orig for k, orig in req_map.items() if k not in stu_set]
    score = round(len(matched) / len(req_map) * 100, 1)
    return score, matched, missing


def init_db():
    conn = get_db()
    cur = conn.cursor()

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS drives (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            company_name TEXT NOT NULL,
            role_title TEXT NOT NULL,
            package_lpa REAL NOT NULL,
            batch_year INTEGER NOT NULL,
            days_left INTEGER NOT NULL DEFAULT 5,
            drive_type TEXT NOT NULL DEFAULT 'On-Campus',
            eligible_branches TEXT NOT NULL,
            min_cgpa REAL NOT NULL DEFAULT 6.5,
            interview_date TEXT NOT NULL,
            required_skills TEXT NOT NULL
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS applications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            drive_id INTEGER NOT NULL,
            student_name TEXT NOT NULL,
            roll_no TEXT NOT NULL,
            branch TEXT NOT NULL,
            batch_year INTEGER NOT NULL,
            student_skills TEXT NOT NULL,
            match_score REAL NOT NULL,
            stage TEXT NOT NULL DEFAULT 'Applied',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (drive_id) REFERENCES drives(id) ON DELETE CASCADE
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            application_id INTEGER NOT NULL,
            old_stage TEXT NOT NULL,
            new_stage TEXT NOT NULL,
            changed_by TEXT NOT NULL,
            changed_at TEXT NOT NULL
        )
        """
    )

    # Safe auto-migrations for existing DBs
    drive_cols = {r[1] for r in cur.execute("PRAGMA table_info(drives)").fetchall()}
    if "days_left" not in drive_cols:
        cur.execute("ALTER TABLE drives ADD COLUMN days_left INTEGER NOT NULL DEFAULT 5")
    if "min_cgpa" not in drive_cols:
        cur.execute("ALTER TABLE drives ADD COLUMN min_cgpa REAL NOT NULL DEFAULT 6.5")

    app_cols = {r[1] for r in cur.execute("PRAGMA table_info(applications)").fetchall()}
    if "match_score" not in app_cols:
        cur.execute("ALTER TABLE applications ADD COLUMN match_score REAL NOT NULL DEFAULT 0.0")
    if "student_skills" not in app_cols:
        cur.execute("ALTER TABLE applications ADD COLUMN student_skills TEXT NOT NULL DEFAULT ''")
    if "stage" not in app_cols:
        cur.execute("ALTER TABLE applications ADD COLUMN stage TEXT NOT NULL DEFAULT 'Applied'")

    if cur.execute("SELECT COUNT(*) FROM drives").fetchone()[0] == 0:
        seed_drives = [
            ("TCS Digital", "Systems Engineer", 7.0, 2026, 5, "On-Campus", "CS/IT,ECE,EE", 6.5, "Dec 26, 10:00 AM", "Python,SQL,Java,Git"),
            ("Fractal Analytics", "Decision Scientist", 14.0, 2025, 3, "Pool Campus", "CS/IT", 7.5, "Dec 27, 02:00 PM", "Python,SQL,Statistics,Pandas"),
            ("Razorpay", "Frontend Engineer Intern", 12.5, 2026, 2, "Off-Campus", "CS/IT,ECE", 7.0, "Dec 28, 11:30 AM", "HTML,CSS,React"),
            ("ZS Associates", "Data Analytics Associate", 11.2, 2026, 6, "On-Campus", "CS/IT,ECE,EE,ME", 7.0, "Dec 30, 09:30 AM", "Python,SQL,Excel,Power BI"),
            ("Infosys", "Specialist Programmer", 9.5, 2025, 4, "On-Campus", "CS/IT,ECE,ME", 6.5, "Jan 03, 01:00 PM", "Python,DSA"),
        ]
        cur.executemany(
            """
            INSERT INTO drives (
                company_name, role_title, package_lpa, batch_year, days_left,
                drive_type, eligible_branches, min_cgpa, interview_date, required_skills
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            seed_drives,
        )

    seed_apps = [
        (1, "Saumya Tiwari", "23CSE104", "CS/IT", 2026, "Python, SQL, React, Git", 75.0, "Interview"),
        (1, "Aarav Mehta", "23CSE118", "CS/IT", 2026, "Python, SQL, Java, Git", 100.0, "Selected"),
        (2, "Riya Sharma", "22CSE055", "CS/IT", 2025, "Python, SQL, Statistics, Pandas", 100.0, "Selected"),
        (3, "Kabir Nair", "23ECE089", "ECE", 2026, "HTML, CSS, React", 100.0, "Interview"),
        (4, "Diya Verma", "23ECE042", "ECE", 2026, "Python, SQL, Excel", 75.0, "Applied"),
        (5, "Vikram Rao", "22ME031", "ME", 2025, "Python, DSA", 100.0, "Rejected"),
        (4, "Ananya Gupta", "23CSE112", "CS/IT", 2026, "Python, SQL, Git, Power BI", 75.0, "Selected"),
        (4, "Rohan Kulkarni", "23ECE019", "ECE", 2026, "SQL, Excel, Power BI", 75.0, "Interview"),
        (4, "Sneha Joshi", "23EE014", "EE", 2026, "Python, SQL, Excel", 75.0, "Applied"),
        (5, "Aditya Pandey", "23ME027", "ME", 2026, "Python, DSA, SQL", 100.0, "Selected"),
        (2, "Priya Dubey", "22CSE081", "CS/IT", 2025, "Python, Pandas, SQL, Statistics", 100.0, "Interview"),
        (3, "Harshvardhan Singh", "23CSE145", "CS/IT", 2026, "HTML, CSS, JavaScript, React, Git", 100.0, "Applied"),
        (3, "Neha Chauhan", "23ECE063", "ECE", 2026, "JavaScript, React, CSS", 66.7, "Rejected"),
        (5, "Karan Malhotra", "23EE038", "EE", 2026, "Python, DSA, Git", 100.0, "Applied"),
        (4, "Pooja Mishra", "22ECE049", "ECE", 2025, "SQL, Power BI, Python", 75.0, "Selected"),
        (4, "Siddharth Iyer", "23ME052", "ME", 2026, "Excel, SQL, Power BI", 75.0, "Withdrawn"),
        (1, "Shruti Tiwari", "23CSE151", "CS/IT", 2026, "Python, SQL, Java, Git", 100.0, "Applied"),
        (2, "Devansh Sharma", "22CSE092", "CS/IT", 2025, "Python, SQL, Pandas, Statistics", 100.0, "Interview"),
        (3, "Tanvi Verma", "23ECE101", "ECE", 2026, "HTML, CSS, React", 100.0, "Selected"),
        (4, "Manish Yadav", "23CSE160", "CS/IT", 2026, "Python, SQL, Excel, Power BI", 100.0, "Applied"),
        (5, "Kritika Singh", "22ECE077", "ECE", 2025, "Python, DSA", 100.0, "Interview"),
        (1, "Ayush Dubey", "23EE045", "EE", 2026, "SQL, Java, Git", 75.0, "Rejected"),
        (2, "Megha Patel", "22CSE104", "CS/IT", 2025, "Python, Statistics, Pandas", 75.0, "Selected"),
        (3, "Nikhil Joshi", "23CSE172", "CS/IT", 2026, "HTML, CSS, React", 100.0, "Applied"),
        (4, "Prachi Mishra", "23ME068", "ME", 2026, "Excel, Power BI, SQL", 75.0, "Interview"),
        (5, "Raghav Kulkarni", "22ME044", "ME", 2025, "Python, DSA, SQL", 100.0, "Selected"),
        (1, "Swati Chauhan", "23ECE119", "ECE", 2026, "Python, SQL, Git", 75.0, "Withdrawn"),
        (2, "Utkarsh Pandey", "22CSE115", "CS/IT", 2025, "Python, SQL, Pandas, Statistics", 100.0, "Rejected"),
        (3, "Ishita Nair", "23ECE134", "ECE", 2026, "HTML, React", 66.7, "Interview"),
        (4, "Tarun Malhotra", "23EE059", "EE", 2026, "Python, Excel, Power BI", 75.0, "Applied"),
        (5, "Anjali Gupta", "22ECE088", "ECE", 2025, "Python, DSA", 100.0, "Selected"),
    ]

    if cur.execute("SELECT COUNT(*) FROM applications").fetchone()[0] < len(seed_apps):
        existing_rolls = {r[0] for r in cur.execute("SELECT roll_no FROM applications").fetchall()}
        for row in seed_apps:
            if row[2] not in existing_rolls:
                cur.execute(
                    """
                    INSERT INTO applications (
                        drive_id, student_name, roll_no, branch, batch_year,
                        student_skills, match_score, stage
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    row,
                )

    conn.commit()
    conn.close()


def is_tpo_authorized(req) -> bool:
    return req.headers.get("X-TPO-Pin", "").strip() == TPO_PIN


def fetch_filtered_payload(year="All", branch="All", roll_no="", sort="default"):
    conn = get_db()
    cur = conn.cursor()

    drive_sql = "SELECT * FROM drives WHERE 1=1"
    drive_params = []
    if year != "All":
        drive_sql += " AND batch_year = ?"
        drive_params.append(int(year))
    drive_sql += " ORDER BY package_lpa DESC, id DESC" if sort == "package_desc" else " ORDER BY id DESC"
    drives = [dict(r) for r in cur.execute(drive_sql, drive_params).fetchall()]

    app_sql = """
        SELECT a.*, d.company_name, d.role_title, d.package_lpa, d.interview_date, d.required_skills
        FROM applications a
        JOIN drives d ON d.id = a.drive_id
        WHERE 1=1
    """
    app_params = []
    if year != "All":
        app_sql += " AND a.batch_year = ?"
        app_params.append(int(year))
    if branch != "All":
        app_sql += " AND a.branch = ?"
        app_params.append(branch)
    if roll_no:
        app_sql += " AND LOWER(a.roll_no) LIKE ?"
        app_params.append(f"%{roll_no.lower()}%")

    app_sql += " ORDER BY d.package_lpa DESC, a.id DESC" if sort == "package_desc" else " ORDER BY a.id DESC"
    raw_apps = [dict(r) for r in cur.execute(app_sql, app_params).fetchall()]

    apps = []
    for a in raw_apps:
        score, matched, missing = compute_skill_match(a["student_skills"], a.get("required_skills", ""))
        a["match_score"] = score
        a["matched_skills"] = matched
        a["missing_skills"] = missing
        apps.append(a)

    total_apps = len(apps)
    selected_apps = [a for a in apps if a["stage"] == "Selected"]
    selected_count = len(selected_apps)
    placement_rate = round((selected_count / total_apps) * 100, 1) if total_apps else 0.0
    avg_pkg = round(sum(a["package_lpa"] for a in selected_apps) / selected_count, 2) if selected_count else 0.0

    branch_groups = {}
    for a in apps:
        b = a["branch"]
        branch_groups.setdefault(b, {"total": 0, "selected": 0, "pkgs": []})
        branch_groups[b]["total"] += 1
        if a["stage"] == "Selected":
            branch_groups[b]["selected"] += 1
            branch_groups[b]["pkgs"].append(float(a["package_lpa"]))

    branches = sorted(branch_groups.keys()) or ["CS/IT", "ECE", "EE", "ME"]
    placement_pct = [
        round((branch_groups[b]["selected"] / branch_groups[b]["total"]) * 100, 1)
        if b in branch_groups and branch_groups[b]["total"] else 0.0
        for b in branches
    ]
    avg_package = [
        round(sum(branch_groups[b]["pkgs"]) / len(branch_groups[b]["pkgs"]), 2)
        if b in branch_groups and branch_groups[b]["pkgs"] else 0.0
        for b in branches
    ]

    skill_counts = {}
    for d in cur.execute("SELECT required_skills FROM drives").fetchall():
        for raw in (d["required_skills"] or "").split(","):
            s = raw.strip()
            if s:
                skill_counts[s] = skill_counts.get(s, 0) + 1
    top_skills = sorted(skill_counts.items(), key=lambda x: (-x[1], x[0]))[:6]

    stages = {"Applied": 0, "Interview": 0, "Selected": 0, "Rejected": 0, "Withdrawn": 0}
    for a in apps:
        if a["stage"] in stages:
            stages[a["stage"]] += 1

    # Deduplicated upcoming interviews grouped by drive + date
    interview_map = {}
    for a in apps:
        if a["stage"] in ("Applied", "Interview"):
            key = (a["company_name"], a["role_title"], a["interview_date"])
            if key not in interview_map:
                interview_map[key] = {
                    "company_name": a["company_name"],
                    "role_title": a["role_title"],
                    "interview_date": a["interview_date"],
                    "candidates_count": 0,
                    "stages": set(),
                }
            interview_map[key]["candidates_count"] += 1
            interview_map[key]["stages"].add(a["stage"])

    upcoming = [
        {
            "company_name": v["company_name"],
            "role_title": v["role_title"],
            "interview_date": v["interview_date"],
            "candidates_count": v["candidates_count"],
            "stage_summary": " / ".join(sorted(v["stages"])),
        }
        for v in interview_map.values()
    ]

    audit_rows = [
        dict(r)
        for r in cur.execute(
            "SELECT * FROM audit_log ORDER BY id DESC LIMIT 12"
        ).fetchall()
    ]

    years = [
        r[0]
        for r in cur.execute(
            "SELECT DISTINCT batch_year FROM drives UNION SELECT DISTINCT batch_year FROM applications ORDER BY 1 DESC"
        ).fetchall()
    ]

    conn.close()

    return {
        "years": years,
        "branches": branches,
        "drives": drives,
        "applications": apps,
        "upcoming_interviews": upcoming,
        "audit_log": audit_rows,
        "summary": {
            "total_applications": total_apps,
            "selected_count": selected_count,
            "placement_rate": placement_rate,
            "avg_package_lpa": avg_pkg,
        },
        "charts": {
            "branches": branches,
            "placement_pct": placement_pct,
            "avg_package": avg_package,
            "skill_labels": [k for k, _ in top_skills],
            "skill_values": [v for _, v in top_skills],
            "stages": stages,
        },
    }


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/dashboard")
def api_dashboard():
    return jsonify(
        fetch_filtered_payload(
            year=request.args.get("year", "All"),
            branch=request.args.get("branch", "All"),
            roll_no=request.args.get("roll_no", "").strip(),
            sort=request.args.get("sort", "default"),
        )
    )


@app.route("/api/auth/tpo", methods=["POST"])
def api_auth_tpo():
    data = request.get_json(silent=True) or {}
    if str(data.get("pin", "")).strip() == TPO_PIN:
        return jsonify({"ok": True})
    return jsonify({"error": "Invalid TPO PIN"}), 401


@app.route("/api/drives", methods=["POST"])
def api_create_drive():
    if not is_tpo_authorized(request):
        return jsonify({"error": "TPO authorization required"}), 401

    data = request.get_json(silent=True) or {}
    company = str(data.get("company_name", "")).strip()
    role = str(data.get("role_title", "")).strip()
    if not company or not role:
        return jsonify({"error": "Company name and role title are required."}), 400

    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO drives (
            company_name, role_title, package_lpa, batch_year, days_left,
            drive_type, eligible_branches, min_cgpa, interview_date, required_skills
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            company,
            role,
            float(data.get("package_lpa") or 6.0),
            int(data.get("batch_year") or 2026),
            int(data.get("days_left") or 5),
            str(data.get("drive_type") or "On-Campus").strip(),
            str(data.get("eligible_branches") or "CS/IT").strip(),
            float(data.get("min_cgpa") or 6.5),
            str(data.get("interview_date") or "TBD").strip(),
            str(data.get("required_skills") or "Python,SQL").strip(),
        ),
    )
    conn.commit()
    drive_id = cur.lastrowid
    conn.close()
    return jsonify({"id": drive_id}), 201


@app.route("/api/drives/<int:drive_id>", methods=["DELETE"])
def api_delete_drive(drive_id):
    if not is_tpo_authorized(request):
        return jsonify({"error": "TPO authorization required"}), 401

    conn = get_db()
    conn.execute("DELETE FROM applications WHERE drive_id = ?", (drive_id,))
    conn.execute("DELETE FROM drives WHERE id = ?", (drive_id,))
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


@app.route("/api/applications", methods=["POST"])
def api_create_application():
    data = request.get_json(silent=True) or {}
    student_name = str(data.get("student_name", "")).strip()
    roll_no = str(data.get("roll_no", "")).strip()
    branch = str(data.get("branch", "CS/IT")).strip()
    student_skills = str(data.get("student_skills", "")).strip()
    batch_year = int(data.get("batch_year") or 2026)
    drive_id = int(data.get("drive_id") or 0)

    if not student_name or not roll_no:
        return jsonify({"error": "Student name and roll number are required."}), 400

    conn = get_db()
    drive = conn.execute("SELECT * FROM drives WHERE id = ?", (drive_id,)).fetchone()
    if not drive:
        conn.close()
        return jsonify({"error": "Selected placement drive not found."}), 404

    match_score, _, _ = compute_skill_match(student_skills, drive["required_skills"])
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO applications (
            drive_id, student_name, roll_no, branch, batch_year, student_skills, match_score, stage
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Applied')
        """,
        (drive_id, student_name, roll_no, branch, batch_year, student_skills, match_score),
    )
    app_id = cur.lastrowid
    conn.commit()
    created = dict(conn.execute("SELECT * FROM applications WHERE id = ?", (app_id,)).fetchone())
    conn.close()
    return jsonify({"application": created}), 201


@app.route("/api/applications/<int:app_id>/stage", methods=["PATCH"])
def api_update_stage(app_id):
    data = request.get_json(silent=True) or {}
    new_stage = str(data.get("stage", "")).strip()
    if new_stage not in ALLOWED_TRANSITIONS:
        return jsonify({"error": "Invalid stage"}), 400

    tpo_ok = is_tpo_authorized(request)
    conn = get_db()
    row = conn.execute("SELECT * FROM applications WHERE id = ?", (app_id,)).fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "Application not found"}), 404

    old_stage = row["stage"]
    if old_stage == new_stage:
        conn.close()
        return jsonify({"ok": True, "stage": new_stage})

    # Enforce finite-state machine rules
    is_terminal = old_stage in ("Selected", "Rejected", "Withdrawn")
    if is_terminal:
        if not tpo_ok or new_stage != "Applied":
            conn.close()
            return jsonify({"error": f"Locked terminal state ({old_stage}). Unlock TPO Mode to reset."}), 403
    elif new_stage not in ALLOWED_TRANSITIONS[old_stage]:
        conn.close()
        return jsonify({"error": f"Invalid transition: {old_stage} → {new_stage}"}), 400

    conn.execute("UPDATE applications SET stage = ? WHERE id = ?", (new_stage, app_id))
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    actor = "TPO Admin" if tpo_ok else "Student"
    conn.execute(
        "INSERT INTO audit_log (application_id, old_stage, new_stage, changed_by, changed_at) VALUES (?, ?, ?, ?, ?)",
        (app_id, old_stage, new_stage, actor, now_str),
    )

    if new_stage == "Selected":
        conn.execute(
            """
            UPDATE applications
            SET stage = 'Withdrawn'
            WHERE roll_no = ? AND id != ? AND stage IN ('Applied', 'Interview')
            """,
            (row["roll_no"], app_id),
        )

    conn.commit()
    conn.close()
    return jsonify({"ok": True, "stage": new_stage, "changed_by": actor})


@app.route("/api/applications/<int:app_id>", methods=["DELETE"])
def api_delete_application(app_id):
    if not is_tpo_authorized(request):
        return jsonify({"error": "TPO authorization required to remove records."}), 401

    conn = get_db()
    conn.execute("DELETE FROM applications WHERE id = ?", (app_id,))
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


@app.route("/api/export.csv")
def api_export_csv():
    year = request.args.get("year", "All")
    branch = request.args.get("branch", "All")
    roll_no = request.args.get("roll_no", "").strip()
    sort = request.args.get("sort", "default")
    payload = fetch_filtered_payload(year=year, branch=branch, roll_no=roll_no, sort=sort)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Filter Scope", f"Year={year}", f"Branch={branch}", f"Roll={roll_no or 'All'}", f"Rows={len(payload['applications'])}"])
    writer.writerow([])
    writer.writerow(["ID", "Student", "Roll No", "Branch", "Batch", "Company", "Role", "CTC (LPA)", "Match %", "Stage"])
    for a in payload["applications"]:
        writer.writerow([
            a["id"], a["student_name"], a["roll_no"], a["branch"], a["batch_year"],
            a["company_name"], a["role_title"], a["package_lpa"], a["match_score"], a["stage"],
        ])
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=placement_report.csv"},
    )


try:
    init_db()
except Exception as exc:
    print(f"DB init warning: {exc}")

if __name__ == "__main__":
    app.run(debug=True, port=5000)