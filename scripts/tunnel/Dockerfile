FROM alpine:3.22
RUN apk add --no-cache openssh-client \
    && ssh-keyscan -T 15 -t ed25519 localhost.run > /etc/ssh/ssh_known_hosts \
    && ssh-keygen -lf /etc/ssh/ssh_known_hosts | grep -F 'SHA256:pG6qrBxubYfWa1Zadu/V0NUgjEDiBds/7e2xzte/QNM'
# Pin matches https://localhost.run/docs/security; never use the host's SSH keys.
USER 65534:65534
ENTRYPOINT ["ssh", "-T", "-F", "/dev/null", "-o", "UserKnownHostsFile=/dev/null", "-o", "StrictHostKeyChecking=yes", "-o", "BatchMode=yes", "-o", "PreferredAuthentications=none", "-o", "IdentityAgent=none", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3", "-o", "ExitOnForwardFailure=yes", "-o", "ConnectTimeout=20", "-R", "80:172.29.232.10:8082", "nokey@localhost.run", "--", "--output", "json", "--inject-http-proxy-headers"]
