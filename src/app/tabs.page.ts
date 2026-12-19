import { Component } from '@angular/core';
import { IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';

/** Quatro separadores, sempre com ícone e nome. */
@Component({
  selector: 'app-tabs',
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel],
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="lista" href="#/lista">
          <ion-icon name="list-outline" aria-hidden="true" />
          <ion-label>Lista</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="poupar" href="#/poupar">
          <ion-icon name="wallet-outline" aria-hidden="true" />
          <ion-label>Poupar</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="ofertas" href="#/ofertas">
          <ion-icon name="pricetag-outline" aria-hidden="true" />
          <ion-label>Ofertas</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="conta" href="#/conta">
          <ion-icon name="person-circle-outline" aria-hidden="true" />
          <ion-label>Conta</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class TabsPage {}
