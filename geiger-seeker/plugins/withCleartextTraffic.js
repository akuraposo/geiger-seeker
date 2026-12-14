const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins')
const fs = require('fs')
const path = require('path')

const NETWORK_SECURITY_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">10.0.2.2</domain>
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">localhost</domain>
  </domain-config>
</network-security-config>
`

module.exports = function withCleartextTraffic(config) {
  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const xmlDir = path.join(modConfig.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml')
      fs.mkdirSync(xmlDir, { recursive: true })
      fs.writeFileSync(path.join(xmlDir, 'network_security_config.xml'), NETWORK_SECURITY_XML, 'utf8')
      return modConfig
    },
  ])

  return withAndroidManifest(config, (modConfig) => {
    const app = modConfig.modResults.manifest.application?.[0]
    if (app) {
      delete app.$['android:usesCleartextTraffic']
      app.$['android:networkSecurityConfig'] = '@xml/network_security_config'
      app.$['android:allowBackup'] = 'false'
    }
    return modConfig
  })
}
