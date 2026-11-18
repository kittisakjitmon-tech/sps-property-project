const { pipeline } = require('node:stream/promises')
const { parseArgs } = require('node:util')

function legacyAttachmentPath(url, bucketName, chatId) {
  try {
    const parsed = new URL(url)
    const prefix = `/v0/b/${bucketName}/o/`
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'firebasestorage.googleapis.com' ||
      !parsed.pathname.startsWith(prefix)) return null
    const path = decodeURIComponent(parsed.pathname.slice(prefix.length))
    return new RegExp(`^messenger/${chatId}/[a-f0-9]{64}-[0-9]+$`).test(path) ? path : null
  } catch {
    return null
  }
}

async function migrateAttachments(db, bucket, chatId, apply) {
  const thread = db.collection('messenger_conversations').doc(chatId)
  let found = 0
  for await (const message of thread.collection('messages').where('direction', '==', 'incoming').stream()) {
    const attachments = message.get('attachments') || []
    if (!attachments.some(item => item.url)) continue
    found += 1
    if (!apply) continue
    const next = []
    for (const { url, ...attachment } of attachments) {
      const oldPath = legacyAttachmentPath(url, bucket.name, chatId)
      if (!oldPath) {
        next.push(attachment)
        continue
      }
      const source = bucket.file(oldPath)
      const storagePath = oldPath.replace(/^messenger\//, 'messenger-private/')
      const destination = bucket.file(storagePath)
      if (!(await destination.exists())[0]) {
        const [metadata] = await source.getMetadata()
        await pipeline(source.createReadStream(), destination.createWriteStream({
          resumable: false,
          metadata: { contentType: metadata.contentType, cacheControl: 'private, no-store' },
        }))
      }
      await source.delete({ ignoreNotFound: true })
      next.push({ ...attachment, storagePath })
    }
    await message.ref.update({ attachments: next }, { lastUpdateTime: message.updateTime })
  }
  return found
}

async function deleteConversation(db, bucket, chatId, apply) {
  const thread = db.collection('messenger_conversations').doc(chatId)
  const pending = db.collection('ai_retry_requests').where('conversationId', '==', chatId)
  const appointments = await db.collection('appointments').where('conversationId', '==', chatId).limit(1).get()
  if (!appointments.empty) throw new Error('Review and resolve linked appointment and Calendar records before deleting this conversation.')
  if (!apply) return
  if ((await thread.get()).exists) await thread.update({ botPaused: true })
  for (const prefix of [`messenger-private/${chatId}/`, `messenger/${chatId}/`]) {
    await bucket.deleteFiles({ prefix })
  }
  await bucket.file(`messenger/avatars/${chatId}.jpg`).delete({ ignoreNotFound: true })
  for await (const request of pending.stream()) await request.ref.delete()
  await db.recursiveDelete(thread)
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      project: { type: 'string' },
      bucket: { type: 'string' },
      chat: { type: 'string' },
      apply: { type: 'boolean' },
    },
  })
  const [operation] = positionals
  if (positionals.length !== 1 || !values.project || !values.bucket || !/^[a-f0-9]{64}$/.test(values.chat || '')
    || !['migrate', 'delete'].includes(operation)) {
    throw new Error('Usage: node messenger-data-maintenance.cjs <migrate|delete> --project PROJECT --bucket BUCKET --chat CHAT_ID [--apply]')
  }
  const admin = require('firebase-admin')
  admin.initializeApp({ projectId: values.project, storageBucket: values.bucket })
  const db = admin.firestore()
  const bucket = admin.storage().bucket()
  if (operation === 'migrate') {
    const count = await migrateAttachments(db, bucket, values.chat, values.apply)
    console.log(`${count} incoming messages ${values.apply ? 'updated' : 'to update'}.`)
  } else {
    await deleteConversation(db, bucket, values.chat, values.apply)
    console.log(values.apply ? 'Conversation data removed.' : 'Ready for deletion after confirming the requester and retention obligations.')
  }
}

if (require.main === module) {
  main().catch(error => { console.error(error.message); process.exitCode = 1 })
}

module.exports = { legacyAttachmentPath, deleteConversation }
