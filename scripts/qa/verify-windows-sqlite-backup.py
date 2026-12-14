"""Windows-only synthetic SQLite backup and restore rehearsal."""
import hashlib
from contextlib import closing
import sqlite3
import tempfile
import sys
from pathlib import Path


def snapshot(root, source, destination):
    source = source.resolve(strict=True)
    if source.parent != root or not source.is_file() or destination.parent != root:
        raise ValueError("Snapshot paths must be inside the isolated rehearsal directory")
    with destination.open("xb"):
        pass
    try:
        with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as src:
            with closing(sqlite3.connect(destination)) as dst:
                src.backup(dst, pages=32)
                if dst.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise RuntimeError("Snapshot failed SQLite integrity check")
    except Exception:
        destination.unlink()
        raise


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    if sys.platform != "win32":
        raise SystemExit("Windows rehearsal only")
    with tempfile.TemporaryDirectory(prefix="mojing-backup-qa-") as folder:
        root = Path(folder).resolve(strict=True)
        source, backup, restored = (root / name for name in (
            "fixture.sqlite", "backup.sqlite", "restored.sqlite"))
        fixture = {"wallet": 52, "progress": 9, "rank": 1108, "receipts": 2}
        with closing(sqlite3.connect(source)) as writer:
            writer.execute("PRAGMA journal_mode=WAL")
            for table, value in fixture.items():
                writer.execute(f"CREATE TABLE {table}(value INTEGER NOT NULL)")
                writer.execute(f"INSERT INTO {table} VALUES (?)", (value,))
            writer.commit()
            wal = root / "fixture.sqlite-wal"
            assert wal.stat().st_size > 0
            before = sha(source), sha(wal)
            snapshot(root, source, backup)
            writer.execute("UPDATE wallet SET value=999")
            snapshot(root, source, restored)
            with closing(sqlite3.connect(restored)) as check:
                assert check.execute("SELECT value FROM wallet").fetchone() == (52,)
            writer.rollback()
            assert before == (sha(source), sha(wal))
        expected = sha(backup)
        restored2 = root / "restored-from-backup.sqlite"
        snapshot(root, backup, restored2)
        with closing(sqlite3.connect(restored2.as_uri() + "?mode=ro", uri=True)) as check:
            for table, value in fixture.items():
                assert check.execute(f"SELECT value FROM {table}").fetchall() == [(value,)]
        for occupied in (backup, source, restored2):
            try:
                snapshot(root, backup, occupied)
            except FileExistsError:
                pass
            else:
                raise AssertionError("Refused to reject a pre-existing target")
        assert sha(backup) == expected
        print("PASS Windows SQLite backup: committed WAL preserved, pending write omitted, "
              "source unchanged, four fixture tables restored, existing targets untouched")


if __name__ == "__main__":
    main()
