// Objection Docs:
// http://vincit.github.io/objection.js/

import { Model } from "objection";
import db from "../db.js";
import {
	ACCESS_LIST_META_SECRET_FIELDS,
	decryptJsonSecretFields,
	encryptJsonSecretFields,
} from "../lib/encrypted-json.js";
import { convertBoolFieldsToInt, convertIntFieldsToBool } from "../lib/helpers.js";
import AccessListAuth from "./access_list_auth.js";
import AccessListClient from "./access_list_client.js";
import now from "./now_helper.js";
import ProxyHostModel from "./proxy_host.js";
import User from "./user.js";

Model.knex(db());

const boolFields = ["is_deleted", "satisfy_any", "pass_auth", "mtls_enabled", "mtls_use_internal"];

class AccessList extends Model {
	/** @type {number} */
	id;
	/** @type {string} */
	name;
	/** @type {Object} */
	meta;
	/** @type {number} */
	owner_user_id;
	/** @type {number} */
	is_deleted;
	/** @type {string} */
	created_on;
	/** @type {string} */
	modified_on;
	/** @type {import("./access_list_auth.js").default[]} */
	items;
	/** @type {import("./access_list_client.js").default[]} */
	clients;

	$beforeInsert() {
		this.created_on = /** @type {any} */ (now());
		this.modified_on = /** @type {any} */ (now());

		// Default for meta
		if (typeof this.meta === "undefined") {
			this.meta = {};
		}
	}

	$beforeUpdate() {
		this.modified_on = /** @type {any} */ (now());
	}

	$parseDatabaseJson(json) {
		const thisJson = super.$parseDatabaseJson(json);
		const boolJson = convertIntFieldsToBool(thisJson, boolFields);
		boolJson.meta = decryptJsonSecretFields(boolJson.meta, ACCESS_LIST_META_SECRET_FIELDS, "access_list.meta");
		return boolJson;
	}

	$formatDatabaseJson(json) {
		const thisJson = convertBoolFieldsToInt(json, boolFields);
		thisJson.meta = encryptJsonSecretFields(thisJson.meta, ACCESS_LIST_META_SECRET_FIELDS, "access_list.meta");
		return super.$formatDatabaseJson(thisJson);
	}

	static get name() {
		return "AccessList";
	}

	static get tableName() {
		return "access_list";
	}

	static get jsonAttributes() {
		return ["meta"];
	}

	static get relationMappings() {
		return {
			owner: {
				relation: Model.HasOneRelation,
				modelClass: User,
				join: {
					from: "access_list.owner_user_id",
					to: "user.id",
				},
				modify: (qb) => {
					qb.where("user.is_deleted", 0);
				},
			},
			items: {
				relation: Model.HasManyRelation,
				modelClass: AccessListAuth,
				join: {
					from: "access_list.id",
					to: "access_list_auth.access_list_id",
				},
			},
			clients: {
				relation: Model.HasManyRelation,
				modelClass: AccessListClient,
				join: {
					from: "access_list.id",
					to: "access_list_client.access_list_id",
				},
			},
			proxy_hosts: {
				relation: Model.HasManyRelation,
				modelClass: ProxyHostModel,
				join: {
					from: "access_list.id",
					to: "proxy_host.access_list_id",
				},
				modify: (qb) => {
					qb.where("proxy_host.is_deleted", 0);
				},
			},
		};
	}
}

export default AccessList;
