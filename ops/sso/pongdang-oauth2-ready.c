// The pinned OAuth2 Proxy image has no shell or HTTP client.
#include <arpa/inet.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

#ifndef HEALTH_PORT
#define HEALTH_PORT 4180
#endif

int main(void) {
    const struct sockaddr_in proxy = {
        .sin_family = AF_INET,
        .sin_port = htons(HEALTH_PORT),
        .sin_addr = { .s_addr = htonl(INADDR_LOOPBACK) },
    };
    const char request[] = "GET /ready HTTP/1.0\r\nHost: localhost\r\nConnection: close\r\n\r\n";
    char status[sizeof("HTTP/1.1 200 ") - 1];

    alarm(2);
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0 || connect(fd, (const struct sockaddr *)&proxy, sizeof(proxy)) != 0)
        return 1;
    if (send(fd, request, sizeof(request) - 1, MSG_NOSIGNAL) != sizeof(request) - 1)
        return 1;
    if (recv(fd, status, sizeof(status), MSG_WAITALL) != sizeof(status))
        return 1;
    return memcmp(status, "HTTP/1.1 200 ", sizeof(status)) != 0 &&
           memcmp(status, "HTTP/1.0 200 ", sizeof(status)) != 0;
}
