Mode: Engineer answer

**The site is up.** I checked it from the public internet just now (19 Nov 2026, 23:42 UTC):
- DNS: `www.example.com` resolves to 104.20.23.154 and 172.66.147.243 through 1.1.1.1 and 8.8.8.8.
- HTTPS: `200 OK` from Cloudflare in 188 ms (connect 18 ms, TLS 47 ms).

So the problem is on the path out of your VPC, not on the partner's side.

## Evidence
- The function times out rather than getting a refusal. That means packets are dropped or never routed. A firewall that rejects them would fail fast.
- The same URL works from the office, so the internet path differs. A Lambda attached to a VPC gets **no public IP**. It reaches the internet only through a NAT gateway (or NAT instance) in a public subnet.

## Ranked hypotheses, each with a test that splits it from the others
1. **No route from the private subnet to a NAT gateway** (most likely). In the VPC console, open the route table of *each* subnet the function uses and look for `0.0.0.0/0 → nat-…`. Missing, `blackhole`, or pointing at an `igw-` instead: that's the cause.
2. **The NAT gateway itself is broken.** It must sit in a **public** subnet (one whose route is `0.0.0.0/0 → igw-`), have state *Available*, and have an Elastic IP attached.
3. **The function's security group blocks outbound traffic.** It needs outbound TCP 443 (and DNS) to `0.0.0.0/0`.
4. **A network ACL** on the private or NAT subnet blocks outbound 443 or the **return ports 1024–65535**.
5. **The partner only allows certain IPs.** If they allowlisted your office IP, the NAT's Elastic IP has to be added too. This usually shows as a 403 or a TLS reset, not a timeout, but ask them.

**Splitting test:** turn on VPC Flow Logs for the function's network interface (ENI). `REJECT` lines point to #3 or #4. `ACCEPT` lines with no reply point to #1 or #2.

## Blast radius
- Adding a `0.0.0.0/0 → NAT` route affects **every** resource in that subnet. That's R2 if the route table is shared.
- Creating a NAT gateway adds hourly and per-GB costs. That's R2 and needs the network owner's approval.
- For AWS services such as S3 or DynamoDB, use VPC endpoints instead of NAT. That doesn't apply here: this is a public partner site.

## Rollback
- Save the route table, security group and network ACL settings first (`describe-*` output into the change record).
- To undo, delete the added route or security group rule.

## Verify
- Invoke the function again: it should get a 200 within its timeout.
- Flow logs should show `ACCEPT` for traffic to 104.20.23.154 or 172.66.147.243 on port 443.

## Ask next
- Does the VPC have a NAT gateway today? Do other private-subnet workloads reach the internet?
- Does the partner restrict callers by source IP?

## Human-run and read-back
Your admin runs everything. Aegis changes nothing. Send back the output of the read-only checks below.

```aegis-desk
Gate: R0 (read-only). Run these from the AWS CLI with read access in the function's account and region.
aws lambda get-function-configuration --function-name <FUNCTION> --query VpcConfig
aws ec2 describe-route-tables --filters Name=association.subnet-id,Values=<SUBNET_ID>
aws ec2 describe-nat-gateways --query "NatGateways[].{id:NatGatewayId,state:State,subnet:SubnetId,eip:NatGatewayAddresses[0].PublicIp}"
aws ec2 describe-security-groups --group-ids <SG_ID> --query "SecurityGroups[].IpPermissionsEgress"
aws ec2 describe-network-acls --filters Name=association.subnet-id,Values=<SUBNET_ID>
Read-back: the 0.0.0.0/0 target for each subnet, NAT state and its subnet, the outbound rules, and any DENY entries in the network ACL.
Gate: R2 for any route, NAT or security group change. Save the pre-state above first, then re-run the read-back after the change.
```
