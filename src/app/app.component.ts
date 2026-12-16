import { ChangeDetectionStrategy, Component, Injector, Input } from '@angular/core';
import { RouterModule, RouterOutlet } from '@angular/router';
import { createCustomElement } from '@angular/elements';
import { FieldComponent } from './field/field.component';
import { FormsModule } from '@angular/forms';
import { RollableComponent } from './rollable/rollable.component';
import { RollablefieldComponent } from './rollablefield/rollablefield.component';
import { TableComponent } from './table/table.component';
import { DiceTowerService } from './dice-tower.service';
import { CommonModule } from '@angular/common';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { ImagefieldComponent } from './imagefield/imagefield.component';
import { ToggleComponent } from './toggle/toggle.component';
import { BoxedIndicatorComponent } from './boxed-indicator/boxed-indicator.component';
import { StepComponent } from './char-creation/step/step.component';
import { GravatarModule } from 'ngx-gravatar';
import { AotmService } from './aotm.service';
import { AuthenticationService } from './auth.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, FormsModule, CommonModule, MatToolbarModule, MatButtonModule, GravatarModule, RouterModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  title = 'charsheet';
  dstatus = false;
  user:any = null;

  @Input() code!: string;
  @Input() state!: string;

  constructor(
    private injector: Injector, 
    private dt: DiceTowerService,
    private aotm: AotmService,
    public auth: AuthenticationService
  ) {
    dt.rolling.subscribe(status=>{
      this.dstatus = status;
    })
  }

  login(){
    this.auth.authenticate();
  }

  logout(){
    this.user = null;
    this.auth.signout();
  }

  closeDice(){
    this.dt.close();
  }

  ngOnInit() {
    this.auth.authenticationChanged.subscribe(ok => {
      if (ok && !this.user) {
        this.aotm.getAgent().subscribe({ next: u => this.user = u, error: () => this.user = null });
      }
    });
    this.auth.restore();

    const csfield = createCustomElement(FieldComponent, { injector: this.injector });
    customElements.define('charsheet-field', csfield);
    const csrollable = createCustomElement(RollableComponent, { injector: this.injector });
    customElements.define('charsheet-rollable', csrollable);
    const csrollablefield = createCustomElement(RollablefieldComponent, { injector: this.injector });
    customElements.define('charsheet-rollable-field', csrollablefield);
    const cstable = createCustomElement(TableComponent, { injector: this.injector });
    customElements.define('charsheet-table', cstable);
    const cimg = createCustomElement(ImagefieldComponent, { injector: this.injector });
    customElements.define('charsheet-image', cimg);
    const ctoggle = createCustomElement(ToggleComponent, { injector: this.injector });
    customElements.define('charsheet-toggle', ctoggle);
    const cboxed = createCustomElement(BoxedIndicatorComponent, { injector: this.injector });
    customElements.define('charsheet-boxed', cboxed);
    const ccstep = createCustomElement(StepComponent, { injector: this.injector });
    customElements.define('charsheet-creation-step', ccstep);
  }
}
