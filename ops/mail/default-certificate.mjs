import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const mailHost = 'mail.bonifacio.work';

async function settings(call) {
  const { list } = await call('SystemSettings/get', {
    ids: ['singleton'], properties: ['id', 'defaultHostname', 'defaultCertificateId'],
  });
  if (list?.length !== 1 || list[0].defaultHostname !== mailHost) {
    throw new Error('Unexpected Stalwart host');
  }
  return list[0].defaultCertificateId ?? null;
}

// A certificate with several SANs is still one certificate. Use the exact
// deployed public leaf so that key rotation never silently picks another one.
export async function selectDefault(call, leaf, action) {
  const current = await settings(call);
  const { list } = await call('Certificate/get', {
    properties: ['id', 'certificate', 'subjectAlternativeNames'],
  });
  const matches = list.filter(({ certificate, subjectAlternativeNames: names }) =>
    names?.mailserver && names[mailHost] && certificate?.['@type'] === 'Text' &&
    new X509Certificate(certificate.value).fingerprint256 === leaf.fingerprint256);
  if (matches.length !== 1 || !matches[0].id) throw new Error('Expected one matching mail certificate');
  const target = matches[0].id;
  if (current !== null && current !== target) throw new Error('A different TLS default is already set');
  if (action === '--check') return current === target ? 'configured' : 'unset';
  if (action !== '--apply' && action !== '--restore-unset') throw new Error('Unknown action');
  const desired = action === '--apply' ? target : null;
  if (current === desired) return 'unchanged';
  await call('SystemSettings/set', { update: { singleton: { defaultCertificateId: desired } } });
  if (await settings(call) !== desired) throw new Error('TLS default readback failed');
  return desired === null ? 'restored' : 'configured';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runtime = resolve(process.argv[2] ?? '.runtime/mail');
  const credential = readFileSync(join(runtime, 'secrets/bootstrap-admin'), 'utf8').trim();
  const leaf = new X509Certificate(readFileSync(join(runtime, 'tls/server.crt')));
  const call = async (method, args) => {
    const response = await fetch('http://127.0.0.1:8093/jmap/', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: 'Basic ' + Buffer.from(credential).toString('base64'),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        using: ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
        methodCalls: [['x:' + method, args, 'tls']],
      }),
    });
    if (!response.ok) throw new Error(method + ' HTTP ' + response.status);
    const [name, result] = (await response.json()).methodResponses?.[0] ?? [];
    if (name !== 'x:' + method || !result || Object.keys(result.notUpdated ?? {}).length) {
      throw new Error('Stalwart rejected ' + method);
    }
    return result;
  };
  console.log('Mail TLS default', await selectDefault(call, leaf, process.argv[3] ?? '--check'));
}
