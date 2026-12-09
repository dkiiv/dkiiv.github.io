---
title: "five boring failures stacked after one power cut"
description: "A tripped breaker took out the gateway, the storage pool, a game save, the GPU device nodes, and an agent database. All five recovered; the repair took about 15 minutes."
date: 2026-10-26
tags:
  - proxmox
  - self-hosting
  - storage
draft: false
---

On 2026-10-26 the server breaker tripped and nothing came back on its own. When power returned, five independent failures were stacked on top of each other. Each one alone would have kept services down. None of them were exotic: a firewall service that was never enabled, consumer SSDs lying about flushes, a save file caught mid-write, a device node that only appears on first use, and a SQLite database that failed its integrity check.

Everything recovered. The thin-pool repair took about 15 minutes, most of it fsck, and all nine thin volumes came back. The lab now comes back by itself after a cut, which a reboot test on 2026-12-02 confirmed: about 7 minutes of outage, every unit and guest up unattended.

## what broke

| # | Layer | Symptom | Root cause |
| --- | --- | --- | --- |
| 1 | gateway | no internet anywhere: the tunnel looped on `ERR`, the Proxmox web UI was unreachable | the NAT service on the Pi was never enabled; rules loaded by hand months earlier lived in memory until the first reboot |
| 2 | storage | all six containers and the VM `stopped`, would not start | thin-pool metadata corrupted: `Check of pool pve/data failed (status:64). Manual repair required!` |
| 3 | game server | crash-looping on `Save data is corrupted`, `OODLE ERROR: LZ corruption` | the save was mid-write at the cut; the two newest backups were corrupted too |
| 4 | inference | server reported healthy, GPUs showed 1 MiB used: it was running on the CPU | `/dev/nvidia-uvm` only appears on first CUDA use; the container bind-mounted it as `optional`, so it booted without it |
| 5 | agent | `Error: storage_unavailable` | the agent's SQLite state database was corrupted by the cut |

### 1. the gateway had no persistence

The Pi that routes for the whole lab had its NAT rules loaded by hand months earlier. They lived in memory, and the service that would have re-applied them on boot was never enabled, so the Pi's first reboot since that day wiped the lab's outbound internet. The host and every container were up but had no internet: the tunnel looped on `ERR` and the web UI did not load.

Fix: enable the service, and rewrite the config file so a reload only rebuilds our own tables and leaves the mesh VPN's tables alone. Before this, a reload would have wiped them.

### 2. the thin pool is the big one

Every container disk and the VM disk live in one LVM thin pool. When its metadata fails the check, Proxmox refuses to activate it on purpose, so every guest stays down no matter how healthy the guests are. `thin_check` said `mapping top-level: node error: checksum error`.

The likely cause: the pool sits on consumer Samsung SATA SSDs (870 QVO / 860 EVO class) with no power-loss protection, and the controller's disk cache policy was left at the default, which lets the drive acknowledge writes it has not flushed. On a cut, those acked-but-unflushed writes vanish, and for thin-pool metadata that means corruption.

### 3. the game save cost about a minute

The cut landed while the save was being written. The two newest backups were corrupted as well; the next-older one opened cleanly. Restoring it cost about a minute of player progress. A good backup opens the game port within about 10 seconds; a bad one logs the corruption error and segfaults, which makes trying them newest-to-oldest fast.

### 4. the GPU nodes were the quiet one

This one was easy to miss because nothing looked broken: the inference server reported healthy while `nvidia-smi` showed 1 MiB used on every card. It had fallen back to CPU. The NVIDIA UVM device node is created lazily, on first CUDA use. The container's config bind-mounted it with `optional`, and the container booted before anything on the host had triggered its creation, so the mount silently did nothing.

Fix: a oneshot unit on the host that runs `nvidia-modprobe -u -c=0` and `nvidia-smi -L` before the guest-start target, so the nodes exist first. It asserts the node is present (`test -c /dev/nvidia-uvm`) so a failure is loud instead of silent.

### 5. the agent database lost 19 rows

`PRAGMA integrity_check` reported invalid page numbers, out-of-order rowids, and broken indexes. The recovery command that worked:

```bash
hermes sessions recover --source state.db --output recovered.db \
  --work-dir work --allow-partial --chunk-size 1
```

Result: 162 of 162 sessions, 16,050 of 16,069 messages, 19 damaged rows lost, integrity `ok`. The `--allow-partial` flag matters: without it, a single row with undecodable UTF-8 stopped the copy at 16,000 of 16,069. `--chunk-size 1` skips only the bad rows instead of abandoning chunks. The corrupt original was kept aside, and the recovered database was installed with the services stopped.

## repairing the thin pool

This is the procedure that worked, in the order that worked. The rule underneath it all: repair the pool before starting anything on top of it. Every extra write to damaged metadata makes recovery worse.

```bash
# 0. confirm: the pool shows inactive (no 'a' in lv_attr)
sudo lvs -a pve
sudo lvchange -ay pve/data        # fails: Check of pool pve/data failed (status:64)

# 1. back up the damaged metadata FIRST (8.1 GB; the root fs has room)
D=/root/thin-meta-backup
sudo mkdir -p $D
sudo lvchange -y -ay pve/data_tmeta </dev/null   # read-only component activation
sudo dd if=/dev/pve/data_tmeta of=$D/data_tmeta.img bs=4M conv=fsync
sudo thin_check /dev/pve/data_tmeta              # record the error
sudo lvchange -an pve/data_tmeta

# 2. dry-run the repair on a COPY and confirm every thin volume survives
cd $D
sudo truncate -s $(stat -c %s data_tmeta.img) repaired.img
sudo thin_repair -i data_tmeta.img -o repaired.img && sudo thin_check repaired.img
sudo thin_dump repaired.img | grep '<device'     # one line per thin LV
sudo lvs -o lv_name,thin_id pve | grep vm-       # ids must match: 9/9 on 2026-10-26

# 3. real repair (writes new metadata via the pmspare LV, keeps the old as data_meta0)
sudo lvconvert -y --repair pve/data </dev/null
sudo lvchange -ay pve/data && sudo lvs pve/data  # now active

# 4. fsck every guest rootfs BEFORE starting it
#    "UNEXPECTED INCONSISTENCY" -> take a thin snapshot first as an undo point,
#    then e2fsck -f -y against the activated LV

# 5. start guests, then check the apps. App-level damage shows up only now.
```

Step 2 is the part that turns a scary operation into a routine one: repairing a copy and diffing the thin-volume IDs against the live ones proves the repair is complete before touching the real pool.

Results per guest: four had only minor issues that fsck auto-fixed. One had a single damaged Docker container JSON log, cleared. The game server container had three orphan inodes moved to `lost+found`; they turned out to be stale fragments of player saves, and the real saves were intact.

Cleanup can wait days: the volume group only had ~7.9 GB free until the old metadata (`data_meta0`, 8.1 GB) and the fsck snapshots were removed, and the root filesystem held the repair backups (the metadata image plus its repaired copy, ~16 GB).

## what stuck

Hardening applied the same day, plus follow-ups verified later:

- **NAT survives reboots.** The firewall service is enabled, and the config is written so a reload cannot wipe the mesh VPN's tables.
- **Every guest starts at boot, in order.** Only one guest had `onboot` set before this; even with healthy storage the lab would not have come back by itself. Now all seven are on boot with explicit startup order, and the inference container gets a 20-second head start (`up=20`) so the others wait for it.
- **SSD write cache disabled** via the controller CLI (`perccli64 /c0/v0 set pdcache=off`). The RAID card keeps its own battery-backed write-back cache, so most write speed stays; what is disabled is the SSDs' internal volatile cache. The setting is stored on the controller and survives reboots.
- **GPU device nodes exist before guests boot** (failure 4's fix).
- **Services that needed a human now start at boot.** The inference server and the game server were started by hand in tmux and nohup. Both are systemd units now. The game server unit stops on SIGTERM because the server saves on TERM, with `Restart=on-failure`.
- **A boot report lands in Telegram.** A oneshot unit after the guests start waits up to 5 minutes for internet (the gateway may still be booting), checks the thin pool is active, starts any `onboot` guest that is not running (retrying every minute for 10 minutes), checks the tunnel service and the UVM device node on the host and inside the inference container, and sends one message. It reports storage problems but never repairs them; a thin-pool repair needs a human.
- **GPU power sequencing is guarded.** The four V100s take their auxiliary power from a separate PSU that must be up about 2 seconds before the server PSU, or no GPU enumerates. After a cut both PSUs get AC at once, so a guard unit escalates once per incident: warm reboot, then a reboot that a shutdown hook turns into a BMC power cycle, then give up and report. The escalation logic was verified by dry run; the real reboot and power-cycle path has not been exercised yet.
- **Volatile GPU tuning is re-applied each boot.** The 200 W power limit and one card's memory overclock are lost on every reboot; a unit re-applies them before the guests start, and the boot report flags it if the overclock is missing.

One thing that helped and was not fixed, because it was already right: the server's BMC power-restore policy is always-on, so the server powered itself back up when the power returned.

## caveats

- **The write-cache fix has not met a real cut.** Disabling the SSD cache removes the most likely corruption cause, but the only re-test since (the 2026-12-02 reboot) was a clean reboot, so the unclean-shutdown path is still unexercised. If write speed matters again, the fix is a UPS with a clean shutdown on low battery, not re-enabling an unprotected cache.
- **The battery-backed cache reports oddly.** The RAID card's battery shows a charge time of 0 hours even at 90% charge. If the pack does not really hold the cache, the controller cache should be write-through instead. Worth checking the controller event log.
- **The GPU guard's real path is untested.** Dry-run verified only, per the note above.
- **There are no off-host backups of the container disks.** The repair worked this time because the metadata damage was small. A dump schedule to another disk or host would make the repair procedure a fallback instead of the only option.
- **No UPS.** One cheap unit on the server, the Pi, and the switch removes this whole class of incident. Until then the lab depends on consumer SSD behavior during cuts.
- The Pi has no RTC, so its clock is wrong until NTP syncs. It does not affect routing.

## how to recover after a cut

Each layer gates the one below it. Do them in order.

1. **Wait 10 minutes.** The host takes a while to come up and the guests auto-start.
2. **Check the boot report.** `OK` means done. A problem list tells you where to start. No message at all usually means the host never finished booting, or the gateway was still down when it ran; console in and read the report from the journal.
3. **Gateway first.** If the host and containers have no internet, the Pi is almost always the cause: check the NAT service is active and the expected tables are present.
4. **Storage next.** If guests are stopped and will not start, check the thin pool activates. If it does not, do not force-start guests over a failing pool; run the repair above.
5. **Services last.** Once containers run, spot-check the inference health endpoint, the game port, and the tunnel.
6. **Remote access.** If the web UI is down but the host is up, check the tunnel service before assuming anything else.

The whole sequence is about 10 minutes of waiting plus one message to read when the boot report says `OK`. That is the point: a future cut becomes a status check, not a debugging session.
