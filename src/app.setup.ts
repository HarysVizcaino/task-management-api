import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { HttpExceptionFilter } from './common/errors/http-exception.filter';

export function configureApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix('api', { exclude: ['health', 'health/ready'] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  return app;
}

export function configureSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Task Management API')
    .setDescription(
      'Task assignment workflow with audit trail, email notifications and optimistic locking. ' +
        'Authorize with a seeded user id in the X-User-Id header ' +
        '(manager: 11111111-1111-1111-1111-111111111111).',
    )
    .setVersion('1.0')
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'X-User-Id',
        description: 'Id of the acting user (simulated authentication)',
      },
      'X-User-Id',
    )
    .addSecurityRequirements('X-User-Id')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document, {
    raw: ['json'],
    swaggerOptions: {
      persistAuthorization: true,
      docExpansion: 'list',
    },
  });
}
