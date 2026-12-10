import { handleAdminRequest } from '../functions/admin-api.js';
import { dispatch } from '../functions/http.js';

export const config = { path: '/api/admi/:action' };

export default function adminApi(request) {
  return dispatch(request, handleAdminRequest);
}
