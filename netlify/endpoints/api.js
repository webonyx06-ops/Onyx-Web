import { handlePublicRequest } from '../functions/api.js';
import { dispatch } from '../functions/http.js';

export const config = { path: '/api/:action' };

export default function api(request) {
  return dispatch(request, handlePublicRequest);
}
