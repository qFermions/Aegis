Mode: Engineer answer
## Engineer answer
**Evidence read:** your error text, plus a certificate lookup for pypi.org (net_tls, 2026-11-19). pypi.org sends its full chain (pypi.org → GlobalSign Atlas R3 DV TLS CA 2025 Q4 → GlobalSign Root R3), the chain verifies, and the certificate is valid until January 2027. pypi.org is not the problem, so the difference is on the new servers. No runbook covers this case, so what follows is reasoning, not a reading of your servers.

**Hypotheses (most likely first):**
1. **The old servers were set up by hand to trust a root that the new ones lack.** That could be your company's TLS-inspection proxy root, or a `pip.conf` `cert=` line, or `REQUESTS_CA_BUNDLE`/`PIP_CERT`, and your Ansible role never captured it. *Test:* on one old and one new server, compare `pip config list`, `env | grep -iE 'proxy|ca_bundle|cert'` and the contents of `/usr/local/share/ca-certificates/` (or `/etc/pki/ca-trust/source/anchors/`).
2. **The new servers reach the internet through a different path that inspects TLS** (a new subnet, a different egress rule or proxy). *Test:* on a new server, run `openssl s_client -connect pypi.org:443 -servername pypi.org </dev/null 2>/dev/null | grep -E 'issuer|Verify'`. If the issuer is GlobalSign, go back to hypothesis 1 or 3. If the issuer names a security product or your company, traffic is being inspected.
3. **The base image is minimal and has no or an old CA bundle** (the `ca-certificates` package is missing, or the Python build points at an empty path). *Test:* `python3 -c "import ssl; print(ssl.get_default_verify_paths())"` and check that the file it names exists.

**Recommendation:** put the missing trust into the Ansible role so every server gets it. Don't use `--trusted-host`, `validate_certs: no` or `PYTHONHTTPSVERIFY=0`. Example for Debian/Ubuntu (on RHEL, use `/etc/pki/ca-trust/source/anchors/` and `update-ca-trust`):
```yaml
- name: Ensure CA bundle is present
  ansible.builtin.package: { name: ca-certificates, state: present }
- name: Install company root (only if hypothesis 1 or 2)
  ansible.builtin.copy: { src: corp-root.crt, dest: /usr/local/share/ca-certificates/corp-root.crt, mode: "0644" }
  notify: update ca trust
- name: Point pip at the system store
  ansible.builtin.copy:
    dest: /etc/pip.conf
    content: "[global]\ncert = /etc/ssl/certs/ca-certificates.crt\n"
# handler: update ca trust -> command: update-ca-certificates
```

**Blast radius:** the three new build servers, changing only the trust store and pip settings. To roll back, remove the added file and run the trust update again. Stop if the issuer you see is a root nobody on your team recognises (see Ask next).

**Verify:** on each new server, `pip download --no-deps requests -d /tmp/x` completes and the Ansible run passes.

**Ask next:** paste the `openssl` issuer line from one new and one old server. That one comparison tells hypothesis 2 apart from 1 and 3.

## Human-run and read-back
- **Add the CA bundle, any company root and the pip setting through Ansible.** Runs it: the build-server owner, through your change process. Confirms first: the issuer comparison is done, and if a root is added, the network/security owner confirms it is your proxy's. Verify: pip installs from pypi.org on all three servers. No runbook gate covers this.

```aegis-desk
Gate: none
```
