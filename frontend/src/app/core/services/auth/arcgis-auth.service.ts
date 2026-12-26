import { Injectable } from '@angular/core';
import OAuthInfo from '@arcgis/core/identity/OAuthInfo';
import IdentityManager from '@arcgis/core/identity/IdentityManager';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class ArcgisAuthService {
  private initialized = false;

  init(): void {
    if (this.initialized) {
      return;
    }

    const info = new OAuthInfo({
      appId: environment.arcgis.appId,
      portalUrl: environment.arcgis.appUrl,
      popup: false,
    });

    IdentityManager.registerOAuthInfos([info]);
    this.initialized = true;
  }
}
