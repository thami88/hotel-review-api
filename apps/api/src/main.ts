import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { toNodeHandler } from 'better-auth/node';
import { json, urlencoded } from 'express';

import { AppModule } from './app.module.js';
import { AuthService } from './modules/auth/auth.service.js';
import type { Request, RequestHandler } from 'express';
import { CorsOptionsDelegate } from '@nestjs/common/internal';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  const config = app.get(ConfigService);
  const auth = app.get(AuthService);

  app.enableShutdownHooks();

  // app.enableCors({
  //   origin: config.getOrThrow<string>('WEB_ORIGIN'),
  //   credentials: true,
  // });
  const corsOptions: CorsOptionsDelegate<Request> = (request, callback) => {
    const isPublicApi = request.path.startsWith('/v1/public/');

    if (isPublicApi) {
      callback(null, {
        origin: '*',
        credentials: false,
        methods: ['GET', 'HEAD', 'OPTIONS'],
        exposedHeaders: ['Retry-After'],
      });
      return;
    }

    callback(null, {
      origin: config.getOrThrow<string>('WEB_ORIGIN'),
      credentials: true,
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    });
  };

  const publicResponseHeaders: RequestHandler = (_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  };

  app.use('/v1/public', publicResponseHeaders);

  app.enableCors(corsOptions);

  // Express 5 route syntax.
  const expressApp = app.getHttpAdapter().getInstance();

  // expressApp.all('/api/auth/*splat', toNodeHandler(auth.instance));
  const authHandler = toNodeHandler(auth.instance);

  const authWithClientIp: RequestHandler = (request, response) => {
    // Replace any value supplied by the caller.
    request.headers['x-auth-client-ip'] = request.socket.remoteAddress ?? '';

    return authHandler(request, response);
  };

  expressApp.all('/api/auth/*splat', authWithClientIp);

  // Register these AFTER the authentication handler.
  app.use(json({ limit: '100kb' }));
  app.use(urlencoded({ extended: false, limit: '100kb' }));

  app.setGlobalPrefix('v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = Number(config.get<string>('PORT', '4000'));
  await app.listen(port);
}

void bootstrap();
