import http from 'k6/http';
import { check } from 'k6';

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate==0'],
    http_reqs: ['count==1'],
  },
};

export default function () {
  const response = http.get(`${__ENV.BASE_URL}/`, { timeout: '5s' });
  check(response, { 'backend responds with 200': (res) => res.status === 200 });
}
