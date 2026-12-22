"""python -m unittest (in api/). Uses a temporary state folder, never data/."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import app as api

AT = "2026-12-22T10:00:00Z"


def todo(n):
    return {"mid": f"m{n}", "at": AT, "type": "todo.add", "todo": {"id": f"t{n}", "text": f"Task {n}", "status": "todo", "completedAt": None, "sortOrder": 0, "createdAt": AT, "source": "manual"}}


class ApiTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        api.STATE, api.BACKUP = (Path(self.dir.name) / "data" / f for f in ("state.json", "state.bak.json"))
        self.http = TestClient(api.app)

    def with_null_event(self):
        st = json.loads(api.STATE.read_text("utf-8"))
        st["snapshot"]["events"].append(None)
        return json.dumps(st)

    def texts(self):
        return [t["text"] for t in self.http.get("/snapshot").json()["todos"]]

    def test_resending_applies_once(self):
        start = len(self.texts())
        for _ in range(2):
            self.assertEqual(self.http.post("/mutations", json=[todo(1)]).json(), {"acknowledged": ["m1"]})
        self.assertEqual(len(self.texts()), start + 1)

    def test_bad_change_saves_nothing(self):
        before = self.texts()
        self.assertEqual(self.http.post("/mutations", json=[todo(1), {"mid": "x"}]).status_code, 422)
        self.assertEqual(self.http.post("/mutations", content="{oops").status_code, 422)
        self.assertEqual(self.texts(), before)

    def test_damaged_state_goes_back_one_save(self):
        self.http.post("/mutations", json=[todo(1)])
        self.http.post("/mutations", json=[todo(2)])
        for junk in ("", "{oops", "[]", '{"snapshot": {}, "applied": []}', self.with_null_event()):
            api.STATE.write_text(junk, "utf-8")
            self.assertIn("Task 1", self.texts())
            self.assertNotIn(None, self.http.get("/snapshot").json()["events"])
        self.assertTrue(list(api.STATE.parent.glob("state.damaged-*.json")))

    def test_failed_restore_never_starts_over(self):
        self.http.post("/mutations", json=[todo(1)])
        self.http.post("/mutations", json=[todo(2)])
        api.STATE.write_text("{oops", "utf-8")
        http = TestClient(api.app, raise_server_exceptions=False)
        with mock.patch.object(api.shutil, "copyfile", side_effect=OSError("disk full")), mock.patch.object(api, "save_state", side_effect=OSError("disk full")):
            self.assertEqual(http.get("/snapshot").status_code, 500)
        self.assertIn("Task 1", self.texts())

    def test_damaged_state_without_backup_is_an_error(self):
        api.STATE.parent.mkdir()
        api.STATE.write_text("{oops", "utf-8")
        self.assertEqual(self.http.get("/snapshot").status_code, 503)
        self.assertEqual(self.http.post("/mutations", json=[todo(1)]).status_code, 503)
        self.assertEqual(api.STATE.read_text("utf-8"), "{oops")

    def test_reducer_matches_the_web_app(self):
        snap = json.loads((api.CONTRACTS / "examples" / "snapshot.json").read_text("utf-8"))
        a, e, x = snap["assignments"][0]["id"], snap["events"][0], snap["exams"][0]["id"]
        muts = [
            {"type": "assignment.setStatus", "targetId": a, "status": "completed"}, {"type": "assignment.setStatus", "targetId": "unknown", "status": "completed"},
            {"type": "assignment.reorder", "ids": [i["id"] for i in reversed(snap["assignments"])] + [a, "unknown"]},
            {"type": "exam.setStatus", "targetId": x, "status": "completed"}, {"type": "exam.setStatus", "targetId": x, "status": "todo"},
            todo(1), todo(1), todo(2), {"type": "todo.setStatus", "targetId": "t1", "status": "completed"}, {"type": "todo.reorder", "ids": ["t2", "t1"]},
            {"type": "event.update", "targetId": e["id"], "patch": {"title": "New", "notes": None}},
            {"type": "event.add", "event": {**e, "id": "copy"}}, {"type": "event.add", "event": e}, {"type": "event.delete", "targetId": e["id"]}, {"type": "event.delete", "targetId": e["id"]},
        ]
        muts = [{"mid": str(n), "at": AT, **m} for n, m in enumerate(muts)]
        js = "import { applyMutation } from './reduce.ts'; let t=''; for await (const c of process.stdin) t+=c; const [s,m]=JSON.parse(t); console.log(JSON.stringify(m.reduce(applyMutation,s)))"
        out = subprocess.run(["node", "--input-type=module", "-e", js], input=json.dumps([snap, muts]), capture_output=True, encoding="utf-8", check=True, cwd=api.HERE.parent / "web" / "src" / "data")
        for m in muts:
            api.apply_mutation(snap, m)
        self.assertEqual(json.loads(out.stdout), snap)


if __name__ == "__main__":
    unittest.main()
