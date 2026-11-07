// Local visual-QA database: a throwaway embedded Postgres so screenshots can
// be taken against real app code without touching production data.
// Run: bun scripts/qa-up.mjs   (blocks; Ctrl-C or SIGTERM to stop)
import EmbeddedPostgres from 'embedded-postgres'

const pg = new EmbeddedPostgres({
  databaseDir: '/home/z/my-project/.qa-pg',
  user: 'cortex',
  password: 'cortex',
  port: 54329,
  persistent: false,
})

try {
  await pg.initialise()
  await pg.start()
  await pg.createDatabase('cortex')
  console.log('QA postgres ready on :54329')
} catch (err) {
  // initialise() fails if the data dir already exists — then just start.
  console.log('data dir exists, starting existing cluster…', String(err).slice(0, 120))
  await pg.start()
  console.log('QA postgres (existing cluster) ready on :54329')
}

process.on('SIGTERM', async () => {
  await pg.stop()
  process.exit(0)
})
setInterval(() => {}, 1 << 30)
