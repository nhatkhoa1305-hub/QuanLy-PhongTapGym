import { masterData } from '../services/master-data.service.js'

function controller(resource, operation, statusCode = 200) {
  return async (req, res) => {
    let args
    switch (operation) {
      case 'list':
        args = [req.validated.query]
        break
      case 'get':
        args = [req.validated.params.id]
        break
      case 'create':
        args = [req.body, req.auth.userId]
        break
      case 'setStatus':
        args = [req.validated.params.id, req.body.status, req.auth.userId]
        break
      default:
        args = [req.validated.params.id, req.body, req.auth.userId]
    }
    const value = await masterData[resource][operation](...args)
    res.status(statusCode).json({ data: value })
  }
}

export const masterDataControllers = {
  list: (resource) => controller(resource, 'list'),
  get: (resource) => controller(resource, 'get'),
  create: (resource) => controller(resource, 'create', 201),
  update: (resource) => controller(resource, 'update'),
  setStatus: (resource) => controller(resource, 'setStatus'),
}
