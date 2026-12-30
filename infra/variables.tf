variable "aws_region" {
  description = "Region for the preview compute and regional resources"
  type        = string
  default     = "eu-north-1"
}

variable "project_repo_url" {
  description = "Public HTTPS URL used by EC2 user data"
  type        = string
  default     = "https://github.com/slotab/beubeumerangFu.git"
}

variable "project_ref" {
  description = "Immutable commit cloned by the preview instance"
  type        = string
  default     = "7b383e0e4a211d8da3fe59da1176cb2f831c5d53"
}

variable "instance_type" {
  description = "EC2 instance type for the prototype"
  type        = string
  default     = "t3.micro"
}

variable "ssh_cidr" {
  description = "Optional CIDR for SSH; empty keeps SSH closed"
  type        = string
  default     = ""
}

variable "waf_rate_limit" {
  description = "Observed requests per client IP and evaluation window"
  type        = number
  default     = 1000

  validation {
    condition     = var.waf_rate_limit >= 10
    error_message = "The WAF rate limit must be at least 10 requests."
  }
}

variable "waf_evaluation_window_sec" {
  description = "WAF rate-based evaluation window"
  type        = number
  default     = 300

  validation {
    condition     = contains([60, 120, 300, 600], var.waf_evaluation_window_sec)
    error_message = "Use 60, 120, 300 or 600 seconds."
  }
}
