package br.elo

import com.google.androidbrowserhelper.locationdelegation.LocationDelegationExtraCommandHandler
import com.google.androidbrowserhelper.trusted.DelegationService

/** Avisos e localização do site com o nome deste app: a permissão é pedida uma vez só. */
class Delegado : DelegationService() {
    override fun onCreate() { super.onCreate(); registerExtraCommandHandler(LocationDelegationExtraCommandHandler()) }
}
