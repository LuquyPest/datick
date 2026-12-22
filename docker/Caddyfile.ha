# High availability (v7): several bot containers, the traffic goes to those that answer 200 on
# /api/health/ready — the active one only by default, all of them with HA_MODE=active (v13).
# PUBLIC_HOST and ACME_EMAIL come from .env.
{
	email {$ACME_EMAIL}
}

{$PUBLIC_HOST} {
	encode zstd gzip
	reverse_proxy bot:3000 bot-standby:3000 {
		# The least busy of the ready ones: sessions are in Redis, any of them can answer
		lb_policy least_conn
		# A container that has just stopped refuses the connection: another one is tried at once
		lb_try_duration 5s
		health_uri /api/health/ready
		health_interval 5s
		health_timeout 3s
		fail_duration 10s
		# Real-time stream (SSE): nothing buffered
		flush_interval -1
	}
}
