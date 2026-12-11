import { Component } from '@angular/core';
import { IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';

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
        <ion-tab-button tab="comparar" href="#/comparar">
          <ion-icon name="git-compare-outline" aria-hidden="true" />
          <ion-label>Comparar</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="destaques" href="#/destaques">
          <ion-icon name="pricetag-outline" aria-hidden="true" />
          <ion-label>Destaques</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="lojas" href="#/lojas">
          <ion-icon name="storefront-outline" aria-hidden="true" />
          <ion-label>Lojas</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class TabsPage {}
