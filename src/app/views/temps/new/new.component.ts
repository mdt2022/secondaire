import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CardModule, ButtonModule, TableModule } from '@coreui/angular';

import { EmploidutempsService } from '../../../service/emploidutemps.service';
import { EnseignerService } from '../../../service/enseigner.service';
import { EnseignantService } from '../../../service/enseignant.service';
import { ClasseEcoleService } from '../../../service/classeecole.service';
import { AnneeuvService } from '../../../service/anneeuv.service';
import { AuthService } from '../../../service/auth.service';
import { EleveecoleService } from '../../../service/eleveecole.service';

import { Emploidutemps } from '../../../model/emploidutemps';
import { Enseigner } from '../../../model/enseigner';
import { Enseignant } from '../../../model/enseignant';
import { Classe } from '../../../model/classe';
import { Anneeuv } from '../../../model/anneeuv';
import { User } from '../../../model/user';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-new',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    CardModule,
    ButtonModule,
    TableModule
  ],
  templateUrl: './new.component.html'
})
export class NewComponent implements OnInit {
  emploiForm!: FormGroup;

  enseignes: Enseigner[] = [];
  enseignants: Enseignant[] = [];
  classes: Classe[] = [];
  anneeuvs: Anneeuv[] = [];

  editMode = false;
  currentId?: number;
  user!: User;

  effectifClasse: number | null = null;
  verificationEffectifEnCours = false;
  verificationEffectifErreur = false;
  private verificationEffectifId = 0;

  matiereSearchText = '';
  showMatiereDropdown = false;
  enseignantSearchText = '';
  showEnseignantDropdown = false;
  classeSearchText = '';
  showClasseDropdown = false;

  jours: string[] = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private emploiService: EmploidutempsService,
    private enseignerService: EnseignerService,
    private enseignantService: EnseignantService,
    private classeService: ClasseEcoleService,
    private anneeuvService: AnneeuvService,
    private authService: AuthService,
    private eleveecoleService: EleveecoleService
  ) { }

  ngOnInit(): void {
    this.user = this.authService.getAdminData();

    this.emploiForm = this.fb.group({
      jour: ['', Validators.required],
      heuredebut: ['', Validators.required],
      heurefin: ['', Validators.required],
      matiere: ['', Validators.required],
      enseignant: ['', Validators.required],
      classe: ['', Validators.required],
      anneeuv: ['', Validators.required]
    });

    this.loadDonnees();

    const emploiToEdit = history.state?.emploi as Emploidutemps | undefined;
    if (emploiToEdit) {
      this.edit(emploiToEdit);
    }
  }

  onSubmit(): void {
    if (this.emploiForm.invalid) {
      this.emploiForm.markAllAsTouched();
      Swal.fire('Formulaire incomplet', 'Veuillez remplir tous les champs obligatoires.', 'warning');
      return;
    }

    const f = this.emploiForm.value;
    const matiereId = Number(f.matiere);
    const professeurId = Number(f.enseignant);
    const classeId = Number(f.classe);
    const anneeuvId = Number(f.anneeuv);

    const payload = {
      jour: f.jour,
      heuredebut: f.heuredebut,
      heurefin: f.heurefin,
      matiere: { id: matiereId },
      professeur: { id: professeurId },
      classe: { id: classeId },
      anneeuv: { id: anneeuvId },
      ecole: { idEcole: this.user.administrateur.ecole.idEcole }
    } as Partial<Emploidutemps>;

    const req = this.editMode && this.currentId
      ? this.emploiService.update(this.currentId, payload as Emploidutemps)
      : this.emploiService.create(payload as Emploidutemps);

    req.subscribe({
      next: () => {
        this.resetForm();
        Swal.fire('Succès', 'L’emploi du temps a été enregistré.', 'success');
        this.backToList();
      },
      error: (err) => {
        console.error('Erreur API :', err);
        Swal.fire('Erreur', 'Impossible d’enregistrer l’emploi du temps.', 'error');
      }
    });
  }

  loadDonnees(): void {
    const idEcole = this.user.administrateur.ecole.idEcole;

    this.enseignantService.getEnseignantEcole(idEcole).subscribe(d => this.enseignants = d);
    this.enseignerService.getAllForEcole(idEcole).subscribe(d => this.enseignes = d);
    this.classeService.getAllClasseParEcole(idEcole).subscribe(d => this.classes = d);
    this.anneeuvService.getAll().subscribe(d => this.anneeuvs = d);
  }

  edit(e: Emploidutemps): void {
    this.editMode = true;
    this.currentId = e.id;

    this.emploiForm.patchValue({
      jour: e.jour,
      heuredebut: e.heuredebut,
      heurefin: e.heurefin,
      matiere: e.matiere?.id,
      enseignant: e.professeur?.id,
      classe: e.classe?.id,
      anneeuv: e.anneeuv?.id
    });

    this.matiereSearchText = e.matiere
      ? `${e.matiere.libelle} | Coef ${e.matiere.coefficient} | Horaire ${e.matiere.horaire} h`
      : '';
    this.enseignantSearchText = e.professeur
      ? `${e.professeur.prenom} ${e.professeur.nom}`
      : '';
    this.classeSearchText = e.classe?.nom || '';
  }

  resetForm(): void {
    this.verificationEffectifId++;
    this.emploiForm.reset();
    this.editMode = false;
    this.currentId = undefined;
    this.effectifClasse = null;
    this.verificationEffectifEnCours = false;
    this.verificationEffectifErreur = false;
    this.matiereSearchText = '';
    this.enseignantSearchText = '';
    this.classeSearchText = '';
  }

  backToList(): void {
    this.router.navigate(['/emploidutemps/liste']);
  }

  get filteredEnseignes(): Enseigner[] {
    const term = this.matiereSearchText.toLowerCase().trim();
    const seenIds = new Set<number>();

    return this.enseignes.filter(e => {
      const matiereId = e.matiere?.id;
      if (!matiereId || seenIds.has(matiereId)) {
        return false;
      }
      const match = !term || (e.matiere?.libelle || '').toLowerCase().includes(term);
      if (match) {
        seenIds.add(matiereId);
      }
      return match;
    });
  }

  get filteredEnseignants(): Enseignant[] {
    const term = this.enseignantSearchText.toLowerCase().trim();
    if (!term) return this.enseignants;
    return this.enseignants.filter(ens =>
      `${ens.prenom || ''} ${ens.nom || ''}`.toLowerCase().includes(term)
    );
  }

  get filteredClasses(): Classe[] {
    const term = this.classeSearchText.toLowerCase().trim();
    if (!term) return this.classes;
    return this.classes.filter(c =>
      (c.nom || '').toLowerCase().includes(term) ||
      (c.filiere || '').toLowerCase().includes(term) ||
      (c.options || '').toLowerCase().includes(term)
    );
  }

  selectMatiere(e: Enseigner): void {
    this.emploiForm.patchValue({ matiere: e.matiere.id });
    this.matiereSearchText = `${e.matiere.libelle} | Coef ${e.matiere.coefficient} | Horaire ${e.matiere.horaire} h`;
    this.showMatiereDropdown = false;
  }

  onMatiereSearchInput(): void {
    this.showMatiereDropdown = true;
    this.emploiForm.patchValue({ matiere: '' });
  }

  clearMatiere(): void {
    this.matiereSearchText = '';
    this.emploiForm.patchValue({ matiere: '' });
    this.showMatiereDropdown = true;
  }

  selectEnseignant(enseignant: Enseignant): void {
    this.emploiForm.patchValue({ enseignant: enseignant.id });
    this.enseignantSearchText = `${enseignant.prenom} ${enseignant.nom}`;
    this.showEnseignantDropdown = false;
  }

  onEnseignantSearchInput(): void {
    this.showEnseignantDropdown = true;
    this.emploiForm.patchValue({ enseignant: '' });
  }

  clearEnseignant(): void {
    this.enseignantSearchText = '';
    this.emploiForm.patchValue({ enseignant: '' });
    this.showEnseignantDropdown = true;
  }

  selectClasse(classe: Classe): void {
    this.emploiForm.patchValue({ classe: classe.id });
    this.classeSearchText = classe.nom;
    this.showClasseDropdown = false;
    this.verifierEffectifClasse();
  }

  onClasseSearchInput(): void {
    this.showClasseDropdown = true;
    this.emploiForm.patchValue({ classe: '' });
    this.effectifClasse = null;
  }

  clearClasse(): void {
    this.classeSearchText = '';
    this.emploiForm.patchValue({ classe: '' });
    this.effectifClasse = null;
    this.showClasseDropdown = true;
  }

  hideDropdown(type: 'matiere' | 'enseignant' | 'classe'): void {
    setTimeout(() => {
      if (type === 'matiere') this.showMatiereDropdown = false;
      if (type === 'enseignant') this.showEnseignantDropdown = false;
      if (type === 'classe') this.showClasseDropdown = false;
    }, 150);
  }

  verifierEffectifClasse(): void {
    const classeId = Number(this.emploiForm.get('classe')?.value);
    const anneeuvId = Number(this.emploiForm.get('anneeuv')?.value);
    const idEcole = this.user.administrateur.ecole.idEcole;
    const verificationId = ++this.verificationEffectifId;

    this.effectifClasse = null;
    this.verificationEffectifEnCours = false;
    this.verificationEffectifErreur = false;
    if (!classeId || !anneeuvId) return;

    this.verificationEffectifEnCours = true;
    this.eleveecoleService.getByClasseAndAnnee([
      String(anneeuvId),
      String(idEcole),
      String(classeId)
    ]).subscribe({
      next: inscriptions => {
        if (verificationId !== this.verificationEffectifId) return;
        this.effectifClasse = inscriptions.length;
        this.verificationEffectifEnCours = false;
      },
      error: err => {
        if (verificationId !== this.verificationEffectifId) return;
        console.error('Erreur lors de la vérification de l’effectif :', err);
        this.verificationEffectifErreur = true;
        this.verificationEffectifEnCours = false;
        Swal.fire('Vérification impossible', 'L’effectif de la classe n’a pas pu être vérifié.', 'error');
      }
    });
  }
}
