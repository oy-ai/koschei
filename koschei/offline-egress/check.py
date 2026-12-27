"""offline-egress gate verdict: sandbox denials, lsof peers, drive results, leftovers.

Usage: check.py <out-dir> <drive-exit-code> <leftover-konyok-count>
Writes <out-dir>/summary.json and prints `RESULT: PASS` or `RESULT: FAIL` as the last line.
"""
import json
import re
import sys
from pathlib import Path

out = Path(sys.argv[1])
drive_rc = int(sys.argv[2])
leftover = int(sys.argv[3] or 0)

pids = {line.strip() for line in (out / "pids.log").read_text().splitlines() if line.strip().isdigit()} if (out / "pids.log").exists() else set()

LOOPBACK = re.compile(r"^(127\.\d+\.\d+\.\d+|\[::1\]|localhost|\*)$")
IPV6_PROBE = "2001:4860:4860::8888"


def host_of(endpoint: str) -> str:
    endpoint = endpoint.strip()
    if endpoint.startswith("["):
        return endpoint[: endpoint.index("]") + 1]
    return endpoint.rsplit(":", 1)[0]


peers, samples = {}, 0
for line in (out / "lsof.log").read_text(errors="replace").splitlines() if (out / "lsof.log").exists() else []:
    fields = line.split()
    if len(fields) < 10 or fields[2] not in pids:
        continue
    samples += 1
    name = fields[9] if not fields[-1].startswith("(") else fields[-2]
    for endpoint in name.split("->"):
        host = host_of(endpoint)
        if not LOOPBACK.match(host):
            peers.setdefault(f"{fields[1]}[{fields[2]}] {name}", 0)
            peers[f"{fields[1]}[{fields[2]}] {name}"] += 1

def netlog_probe_connects(path: Path) -> int:
    """Count UDP connects to the Chromium IPv6 reachability probe address (the netlog may be cut off at exit)."""
    if not path.exists():
        return 0
    text = path.read_text(errors="replace")
    head = text[: text.find('"events"')].rstrip().rstrip(",") + "}"
    try:
        types = {v: k for k, v in json.loads(head)["constants"]["logEventTypes"].items()}
    except (ValueError, KeyError):
        return 0
    count = 0
    for line in text.splitlines():
        line = line.strip().rstrip(",")
        if not line.startswith("{") or '"type"' not in line:
            continue
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if types.get(event.get("type")) == "UDP_CONNECT" and (event.get("params") or {}).get("address") == f"[{IPV6_PROBE}]:443":
            count += 1
    return count


# The kernel redacts the remote address in sandbox reports ("remote:*:443"), so a :443 denial is matched to the probe
# by count: at most one per UDP_CONNECT to the probe address in the netlog. A UDP connect sends no packet.
probe_budget = netlog_probe_connects(out / "netlog.json")
denials, allowlisted = [], []
for line in (out / "sandbox-log.txt").read_text(errors="replace").splitlines() if (out / "sandbox-log.txt").exists() else []:
    if "deny" not in line or "network-outbound" not in line:
        continue
    match = re.search(r"Sandbox: (.+?)\((\d+)\) deny", line)
    process, pid = (match.group(1), match.group(2)) if match else ("?", "?")
    ours = pid in pids or "Koschei" in process or "konyok" in process
    if not ours:
        continue
    if line.rstrip().endswith("remote:*:443") and "Koschei Helper" in process and len(allowlisted) < probe_budget:
        allowlisted.append(line[-200:])
    else:
        denials.append(line[-300:])

drive = json.loads((out / "drive.json").read_text()) if (out / "drive.json").exists() else []
summary = {
    "processes": len(pids),
    "lsof_samples_for_app": samples,
    "non_loopback_peers": peers,
    "sandbox_denials": denials,
    "allowlisted_ipv6_probe": len(allowlisted),
    "drive": drive,
    "drive_exit": drive_rc,
    "leftover_konyok": leftover,
}
ok = drive_rc == 0 and not peers and not denials and leftover == 0 and samples > 0 and len(drive) > 0
summary["result"] = "PASS" if ok else "FAIL"
(out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
print(json.dumps({k: v for k, v in summary.items() if k != "drive"}, indent=2))
for row in drive:
    print("drive:", json.dumps(row))
print(f"RESULT: {summary['result']}")
sys.exit(0 if ok else 1)
