output "instance_id" {
  description = "Preview EC2 instance ID"
  value       = aws_instance.game.id
}

output "elastic_ip" {
  description = "Stable public IP of the preview instance"
  value       = aws_eip.game.public_ip
}

output "cloudfront_distribution_id" {
  description = "Preview CloudFront distribution ID"
  value       = aws_cloudfront_distribution.game_websocket.id
}

output "websocket_url" {
  description = "Secure WebSocket endpoint for the browser client"
  value       = "wss://${aws_cloudfront_distribution.game_websocket.domain_name}/ws"
}

output "waf_log_group" {
  description = "Redacted WAF log group with limited retention"
  value       = aws_cloudwatch_log_group.waf.name
}
