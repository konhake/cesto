import { Component, inject } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  alertCircleOutline,
  arrowUndoOutline,
  basketOutline,
  cardOutline,
  checkmarkCircle,
  checkmarkOutline,
  chevronForwardOutline,
  closeOutline,
  cloudDownloadOutline,
  cloudOfflineOutline,
  createOutline,
  documentTextOutline,
  ellipsisVertical,
  gitCompareOutline,
  informationCircleOutline,
  listOutline,
  pricetagOutline,
  refreshOutline,
  removeOutline,
  searchOutline,
  shareOutline,
  storefrontOutline,
  swapHorizontalOutline,
  timeOutline,
  trashOutline,
  warningOutline,
} from 'ionicons/icons';
import { DataService } from './core/data.service';
import { SettingsService } from './core/settings.service';

@Component({
  selector: 'app-root',
  imports: [IonApp, IonRouterOutlet],
  template: `<ion-app><ion-router-outlet /></ion-app>`,
})
export class App {
  constructor() {
    addIcons({
      addOutline, alertCircleOutline, arrowUndoOutline, basketOutline, cardOutline, checkmarkCircle, checkmarkOutline,
      chevronForwardOutline, closeOutline, cloudDownloadOutline, cloudOfflineOutline, createOutline, documentTextOutline,
      ellipsisVertical, gitCompareOutline, informationCircleOutline, listOutline, pricetagOutline, refreshOutline, removeOutline,
      searchOutline, shareOutline, storefrontOutline, swapHorizontalOutline, timeOutline, trashOutline, warningOutline,
    });
    inject(SettingsService); // aplica o tema
    void inject(DataService).load();
  }
}
