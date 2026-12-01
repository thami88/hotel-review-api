import { SetMetadata } from '@nestjs/common';

export const PUBLIC_ROUTE = 'app:public-route';
export const HOTEL_ACCESS = 'app:hotel-access';
export const SUPER_ADMIN_ONLY = 'app:super-admin-only';

export const Public = () => SetMetadata(PUBLIC_ROUTE, true);

export const RequireHotelAccess = () => SetMetadata(HOTEL_ACCESS, true);

export const RequireSuperAdmin = () => SetMetadata(SUPER_ADMIN_ONLY, true);
