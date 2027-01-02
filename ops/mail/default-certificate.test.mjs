import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import { test } from 'node:test';
import { rootCertificates } from 'node:tls';
import { selectDefault } from './default-certificate.mjs';

const leaf = new X509Certificate(rootCertificates[0]);
const cert = {
  id: 'one', certificate: { '@type': 'Text', value: rootCertificates[0] },
  subjectAlternativeNames: { mailserver: true, 'mail.bonifacio.work': true },
};

function mock(list, current = null) {
  const updates = [];
  const call = async (method, args) => {
    if (method === 'Certificate/get') return { list };
    if (method === 'SystemSettings/get') {
      return { list: [{ defaultHostname: 'mail.bonifacio.work', defaultCertificateId: current }] };
    }
    assert.equal(method, 'SystemSettings/set');
    updates.push(args);
    current = args.update.singleton.defaultCertificateId;
    return {};
  };
  return { call, updates };
}

test('check is read-only and repeated apply only changes the default once', async () => {
  const { call, updates } = mock([cert]);
  assert.equal(await selectDefault(call, leaf, '--check'), 'unset');
  assert.equal(updates.length, 0);
  assert.equal(await selectDefault(call, leaf, '--apply'), 'configured');
  assert.equal(await selectDefault(call, leaf, '--apply'), 'unchanged');
  assert.deepEqual(updates, [{ update: { singleton: { defaultCertificateId: 'one' } } }]);
  assert.equal(await selectDefault(call, leaf, '--restore-unset'), 'restored');
  assert.equal(updates[1].update.singleton.defaultCertificateId, null);
});

test('reject a different default, ambiguous names or an unmatched deployed certificate', async () => {
  const rotated = { ...cert, certificate: { '@type': 'Text', value: rootCertificates[1] } };
  for (const { call, updates } of [mock([cert], 'other'), mock([cert, cert]), mock([rotated]), mock([])]) {
    await assert.rejects(selectDefault(call, leaf, '--apply'));
    assert.equal(updates.length, 0);
  }
});
