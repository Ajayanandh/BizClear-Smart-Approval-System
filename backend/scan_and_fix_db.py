import sqlite3

conn = sqlite3.connect("bizclear.db")
cur = conn.cursor()

tables = [r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'")]
print("Found tables:", tables)

for t in tables:
    cols = [c[1] for c in cur.execute(f"PRAGMA table_info({t})")]
    for col in cols:
        try:
            cnt = cur.execute(f"SELECT count(*) FROM {t} WHERE \"{col}\" LIKE ?", ('%nsws%',)).fetchone()[0]
            if cnt > 0:
                print(f"Found {cnt} in {t}.{col}")
        except Exception as e:
            pass

# Fix in all tables
# 1. approval_requirements
cur.execute("""
    UPDATE approval_requirements 
    SET source_url = 'https://tnswp.com/'
    WHERE source_url LIKE '%nsws%' OR source_url LIKE '%tnsws.tn.gov.in%'
""")
print("Updated approval_requirements source_url:", cur.rowcount)

cur.execute("""
    UPDATE approval_requirements 
    SET source_type = 'Tamil Nadu Single Window System (TNSWS)'
    WHERE source_type LIKE '%NSWS%' OR source_type LIKE '%TTNSWS%'
""")
print("Updated approval_requirements source_type:", cur.rowcount)

# 2. approvals table again to be thorough
cur.execute("""
    UPDATE approvals 
    SET source_url = 'https://tnswp.com/'
    WHERE source_url LIKE '%nsws%' OR source_url LIKE '%tnsws.tn.gov.in%'
""")
print("Updated approvals source_url:", cur.rowcount)

cur.execute("""
    UPDATE approvals 
    SET source_type = 'Tamil Nadu Single Window System (TNSWS)'
    WHERE source_type LIKE '%NSWS%' OR source_type LIKE '%TTNSWS%'
""")
print("Updated approvals source_type:", cur.rowcount)

# 3. Check any other table where 'nsws' might exist
for t in tables:
    cols = [c[1] for c in cur.execute(f"PRAGMA table_info({t})")]
    for col in cols:
        try:
            cur.execute(f"UPDATE {t} SET \"{col}\" = REPLACE(\"{col}\", 'https://www.nsws.gov.in/portal/approvals', 'https://tnswp.com/') WHERE \"{col}\" LIKE '%nsws%'")
            if cur.rowcount > 0:
                print(f"Replaced nsws URL in {t}.{col}: {cur.rowcount}")
            cur.execute(f"UPDATE {t} SET \"{col}\" = REPLACE(\"{col}\", 'National Single Window System (NSWS)', 'Tamil Nadu Single Window System (TNSWS)') WHERE \"{col}\" LIKE '%NSWS%'")
            if cur.rowcount > 0:
                print(f"Replaced NSWS name in {t}.{col}: {cur.rowcount}")
        except Exception:
            pass

conn.commit()

# Final check
total_nsws = 0
for t in tables:
    cols = [c[1] for c in cur.execute(f"PRAGMA table_info({t})")]
    for col in cols:
        try:
            cnt = cur.execute(f"SELECT count(*) FROM {t} WHERE \"{col}\" LIKE ?", ('%nsws%',)).fetchone()[0]
            if cnt > 0:
                print(f"REMAINING: {cnt} in {t}.{col}")
                total_nsws += cnt
        except Exception:
            pass

print(f"Scan complete. Total remaining NSWS references in DB: {total_nsws}")
conn.close()
