# 메일 서버의 기본 TLS 인증서

Stalwart 0.16.25에서 클라이언트가 연결할 서버 이름(SNI)을 보내지 않을 때
`tls.multiple-certificates-available` 경고가 발생했다. 2027-01-02에 운영 관리
API로 확인한 인증서 객체는 한 개였다. 한 장에 대체 이름이 네 개 등록돼 있었고
[기본 인증서](https://stalw.art/docs/ref/object/system-settings/#defaultcertificateid)는
지정되지 않았다. 기존 인증서를 기본값으로 지정한 후 같은 연결에서 경고가 사라졌다.

## 적용과 복구

서버에서 인증서를 처음 등록하거나 새 메일 설정을 복구한 후 기본값을 확인한다.
운영 계정으로 기존 메일 전용 설치 경로와 내부 인증서를 사용한다. 이 저장소에는
메일 서비스의 Compose 파일, 복구 자격 증명, 인증서를 넣지 않는다.

1. 유지보수 전에 `node --test ops/mail/default-certificate.test.mjs`로 테스트한다.
2. 현장 설치 절차에 따라 메일 서버 하나만 로컬 관리 모드로 기동한다.
   기존 관리 주소는 `127.0.0.1:8093`이다. 실패 시에도 즉시 정상 구성으로 돌아가야 한다.
3. 아래 첫 명령으로 상태를 확인한다. `unset`인 경우에만 두 번째 명령을 사용한다.
   스크립트는 `mailserver`와 `mail.bonifacio.work`를 모두 포함하면서
   `tls/server.crt`와 정확히 일치하는 인증서 한 개를 요구한다.
   이미 다른 기본값이 있으면 중단한다.

   ```sh
   node ops/mail/default-certificate.mjs "$MAIL_RUNTIME" --check
   node ops/mail/default-certificate.mjs "$MAIL_RUNTIME" --apply
   ```

4. 변경 전 값이 `unset`이었고 복구가 필요한 경우 같은 스크립트에
   `--restore-unset`을 전달하면 기본값만 비울 수 있다.
5. 메일 서버의 정상 구성을 복구한다. 기존 이미지와 볼륨이 그대로인지, 복구 관리자
   인증이 401로 거부되는지 확인한다. 내부 인증기관을 사용한 SMTP 연결을 이름 지정 및
   미지정 두 방식으로 검사하고 새 경고가 없는지 본다. 다음 명령은 메일을 전송하지 않는다.

   ```sh
   openssl s_client -connect 127.0.0.1:2466 -servername mailserver -verify_hostname mailserver \
     -CAfile "$MAIL_RUNTIME/tls/ca.crt" -verify_return_error -brief </dev/null
   openssl s_client -connect 127.0.0.1:2466 -noservername -verify_hostname mailserver \
     -CAfile "$MAIL_RUNTIME/tls/ca.crt" -verify_return_error -brief </dev/null
   ```
