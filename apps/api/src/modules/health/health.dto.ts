import { ApiProperty } from '@nestjs/swagger'

export class HealthResponse {
  @ApiProperty({ enum: ['ok'] })
  status!: 'ok'

  @ApiProperty({ example: 'CustomerHub API' })
  application!: 'CustomerHub API'

  @ApiProperty({ enum: ['connected'] })
  database!: 'connected'

  @ApiProperty({ type: String, format: 'date-time' })
  timestamp!: string
}

export class HealthUnavailableResponse {
  @ApiProperty({ example: 503 })
  statusCode!: number

  @ApiProperty({ enum: ['SERVICE_UNAVAILABLE'] })
  error!: 'SERVICE_UNAVAILABLE'

  @ApiProperty({ type: String, format: 'date-time' })
  timestamp!: string
}
