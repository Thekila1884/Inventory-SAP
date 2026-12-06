// Función serverless de Vercel: todo /api/* entra aquí y se procesa
// con el mismo handler que usa `node server.mjs` en local.
import { handler } from '../server.mjs'

export default handler
