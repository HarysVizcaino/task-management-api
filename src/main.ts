import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp, configureSwagger } from './app.setup';

async function bootstrap() {
  const app = configureApp(await NestFactory.create(AppModule));
  configureSwagger(app);
  await app.listen(process.env.PORT ?? 3000);
}

bootstrap().catch((error) => {
  console.error(error);
  process.exit(1);
});
