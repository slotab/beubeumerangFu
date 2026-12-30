terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
}

data "aws_caller_identity" "current" {}

data "aws_iam_policy" "ssm" {
  arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_vpc" "default" {
  default = true
}

data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"]

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

data "aws_ec2_managed_prefix_list" "cloudfront_origin_facing" {
  name = "com.amazonaws.global.cloudfront.origin-facing"
}

data "aws_cloudfront_cache_policy" "caching_disabled" {
  provider = aws.us_east_1
  name     = "Managed-CachingDisabled"
}

data "aws_cloudfront_origin_request_policy" "all_viewer" {
  provider = aws.us_east_1
  name     = "Managed-AllViewer"
}

data "aws_cloudfront_response_headers_policy" "security_headers" {
  provider = aws.us_east_1
  name     = "Managed-SecurityHeadersPolicy"
}

resource "aws_iam_role" "game_ssm" {
  name_prefix        = "beumerang-web-preview-ssm-"
  assume_role_policy = file("${path.module}/assume_role_policy.json")

  tags = {
    Name        = "beumerang-web-preview-ssm"
    Environment = "preview"
  }
}

resource "aws_iam_role_policy_attachment" "game_ssm" {
  role       = aws_iam_role.game_ssm.name
  policy_arn = data.aws_iam_policy.ssm.arn
}

resource "aws_iam_instance_profile" "game" {
  name_prefix = "beumerang-web-preview-"
  role        = aws_iam_role.game_ssm.name
}

resource "aws_security_group" "game" {
  name_prefix = "beumerang-web-preview-"
  description = "Preview WebSocket game server"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description     = "CloudFront origin-facing HTTP for the WebSocket proxy"
    from_port       = 80
    to_port         = 80
    protocol        = "tcp"
    prefix_list_ids = [data.aws_ec2_managed_prefix_list.cloudfront_origin_facing.id]
  }

  dynamic "ingress" {
    for_each = var.ssh_cidr == "" ? toset([]) : toset([var.ssh_cidr])
    content {
      description = "Optional SSH administration"
      from_port   = 22
      to_port     = 22
      protocol    = "tcp"
      cidr_blocks = [ingress.value]
    }
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name        = "beumerang-web-preview"
    Environment = "preview"
  }
}

resource "aws_eip" "game" {
  domain = "vpc"

  tags = {
    Name        = "beumerang-web-preview"
    Environment = "preview"
  }
}

resource "aws_instance" "game" {
  ami                         = data.aws_ami.ubuntu.id
  instance_type               = var.instance_type
  vpc_security_group_ids      = [aws_security_group.game.id]
  iam_instance_profile        = aws_iam_instance_profile.game.name
  associate_public_ip_address = true
  user_data_replace_on_change = true

  user_data = templatefile("${path.module}/user_data.sh", {
    repo_url = var.project_repo_url
    repo_ref = var.project_ref
  })

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }

  credit_specification {
    # Avoid unexpected surplus charges on burstable instances.
    cpu_credits = "standard"
  }

  root_block_device {
    volume_size = 20
    volume_type = "gp3"
    encrypted   = true
  }

  tags = {
    Name        = "beumerang-web-preview"
    Environment = "preview"
  }
}

resource "aws_eip_association" "game" {
  instance_id   = aws_instance.game.id
  allocation_id = aws_eip.game.allocation_id
}

resource "aws_wafv2_web_acl" "game" {
  provider = aws.us_east_1
  name     = "beumerang-web-preview-cloudfront"
  scope    = "CLOUDFRONT"

  default_action {
    allow {}
  }

  rule {
    name     = "RateLimitForwardedClient"
    priority = 1

    action {
      count {}
    }

    statement {
      rate_based_statement {
        limit                 = var.waf_rate_limit
        aggregate_key_type    = "IP"
        evaluation_window_sec = var.waf_evaluation_window_sec
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "BeumerangPreviewRateLimit"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "BeumerangPreviewWaf"
    sampled_requests_enabled   = true
  }

  tags = {
    Name        = "beumerang-web-preview-cloudfront"
    Environment = "preview"
  }
}

resource "aws_cloudwatch_log_group" "waf" {
  provider          = aws.us_east_1
  name              = "aws-waf-logs-beumerang-web-preview"
  retention_in_days = 7

  tags = {
    Name        = "beumerang-web-preview-waf-logs"
    Environment = "preview"
  }
}

resource "aws_wafv2_web_acl_logging_configuration" "game" {
  provider = aws.us_east_1

  resource_arn            = aws_wafv2_web_acl.game.arn
  log_destination_configs = [aws_cloudwatch_log_group.waf.arn]

  redacted_fields {
    single_header {
      name = "authorization"
    }
  }

  redacted_fields {
    single_header {
      name = "cookie"
    }
  }
}

resource "aws_cloudfront_distribution" "game_websocket" {
  provider = aws.us_east_1

  enabled         = true
  comment         = "Beumerang Foufou preview secure WebSocket"
  http_version    = "http1.1"
  is_ipv6_enabled = true
  price_class     = "PriceClass_100"
  web_acl_id      = aws_wafv2_web_acl.game.arn

  origin {
    origin_id   = "beumerang-web-preview-ec2"
    domain_name = aws_eip.game.public_dns

    custom_origin_config {
      http_port                = 80
      https_port               = 443
      origin_protocol_policy   = "http-only"
      origin_ssl_protocols     = ["TLSv1.2"]
      origin_read_timeout      = 120
      origin_keepalive_timeout = 5
    }
  }

  default_cache_behavior {
    target_origin_id           = "beumerang-web-preview-ec2"
    viewer_protocol_policy     = "https-only"
    allowed_methods            = ["GET", "HEAD", "OPTIONS"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = false
    cache_policy_id            = data.aws_cloudfront_cache_policy.caching_disabled.id
    origin_request_policy_id   = data.aws_cloudfront_origin_request_policy.all_viewer.id
    response_headers_policy_id = data.aws_cloudfront_response_headers_policy.security_headers.id
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }

  tags = {
    Name        = "beumerang-web-preview-websocket"
    Environment = "preview"
  }
}
