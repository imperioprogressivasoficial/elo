package edu

import com.google.androidbrowserhelper.trusted.DelegationService
import com.google.androidbrowserhelper.trusted.LauncherActivity

/** O lado dos pais: a mesma conta do site, em tela cheia. */
class Pais : LauncherActivity()

/** Avisos do site com o nome e o ícone deste app. */
class Delegado : DelegationService()
