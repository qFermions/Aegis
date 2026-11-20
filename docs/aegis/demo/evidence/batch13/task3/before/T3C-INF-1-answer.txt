Mode: Engineer answer
## Engineer answer
**Evidence read:** your `kubectl describe` output. cert-manager says `web-tls` is Ready and valid until 2027-02-20, so the new certificate is in the Kubernetes Secret. Monitoring looks at the certificate served on port 443, which is a different thing. So the new certificate exists, but something on the path to www.example.org is still serving the old one. No runbook covers this exact symptom, so these steps are reasoning, not a known fix. I didn't probe the host because it looks like a placeholder name.

**Hypotheses (most likely first):**
1. **The Ingress uses a different Secret.** The Ingress's `tls.secretName` doesn't match the Certificate's `spec.secretName`, so the renewal went into a Secret nothing serves. Test: compare the two names.
2. **Something in front of the cluster handles TLS.** A CDN, WAF or cloud load balancer could hold its own copy of the old certificate. Test: does www.example.org resolve to the Ingress's address?
3. **The Ingress controller hasn't reloaded, or a second Ingress or a default certificate wins.** Test: compare the serial number served on the wire with the one in the Secret, with and without SNI (the hostname sent during the TLS handshake).
4. **Monitoring is stale.** It checks once a day or checks another IP. Test: re-run the check manually and look at which IP it hit.

**Recommendation:** run these read-only checks first. The first output that doesn't match tells you which hypothesis is right.
```bash
# 1. Secret name: Certificate vs Ingress
kubectl get certificate web-tls -n web -o jsonpath='{.spec.secretName}{"\n"}'
kubectl get ingress -n web -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.spec.tls[*].secretName}{" "}{.spec.tls[*].hosts}{"\n"}{end}'
# 2. Where the name points vs the ingress address
dig +short www.example.org
kubectl get ingress -n web -o wide
# 3. Served cert vs stored cert (compare serial + notAfter)
openssl s_client -connect www.example.org:443 -servername www.example.org </dev/null 2>/dev/null | openssl x509 -noout -serial -enddate
kubectl get secret <SECRET_NAME> -n web -o jsonpath='{.data.tls\.crt}' | base64 -d | openssl x509 -noout -serial -enddate
```
What fixes each cause:
- **Wrong Secret name:** point the Ingress `tls.secretName` at the Certificate's Secret.
- **CDN or load balancer:** load the new certificate there, or switch it to a certificate it manages itself.
- **Controller didn't reload:** restart the controller with a rolling restart.

**Blast radius:**
- **Ingress edit:** affects only this host. Rollback is re-applying the previous YAML.
- **Controller restart:** affects every host behind that controller.
- **Edge certificate swap:** affects every name on that certificate.

Stop if the served certificate's names don't include www.example.org, or if the chain doesn't verify.

**Verify:** the serial and expiry date served on port 443 match the Secret, and monitoring's next check shows 2027-02-20.

**Ask next:** is there a CDN or cloud load balancer in front of this Ingress?

## Human-run and read-back
- **Fix the Secret reference, or the edge certificate, or reload the controller (whichever the tests point to).** Runs it: the cluster or edge owner, through the team's change process. Confirms first: they have saved the current Ingress YAML or edge certificate, and they're in a change window if this is a controller restart. Verify: port 443 serves the serial that is in the Secret, valid until 2027-02-20. No runbook gate covers this.

```aegis-desk
Gate: none
```
