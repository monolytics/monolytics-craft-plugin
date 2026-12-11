<?php

declare(strict_types=1);

namespace monolytics\monolytics;

final class InstallCode
{
    public const INSTALL_SOURCE = 'craft';
    public const TRACKER_URL = 'https://cloud.monolytics.app/tracker.js';

    public static function build(string $domainCode, bool $waitForConsent): ?string
    {
        $domainCode = trim($domainCode);
        if ($domainCode === '') {
            return null;
        }

        $settings = ['domainCode' => $domainCode, 'installSource' => self::INSTALL_SOURCE];
        if ($waitForConsent) {
            $settings['isTrackingEnabled'] = false;
        }

        try {
            $settingsJson = json_encode(
                $settings,
                JSON_THROW_ON_ERROR | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_SLASHES
            );
        } catch (\JsonException) {
            return null;
        }

        return '(function (windowArg, documentArg, scriptSrc, argA, argB) {'
            . ' windowArg.monolytics = windowArg.monolytics || function () {'
            . ' (windowArg.monolytics.q = windowArg.monolytics.q || []).push(arguments); };'
            . ' windowArg._monolyticsSettings = ' . $settingsJson . ';'
            . " argA = documentArg.getElementsByTagName('head')[0];"
            . " argB = documentArg.createElement('script');"
            . ' argB.async = 1;'
            . ' argB.src = scriptSrc;'
            . ' argA.appendChild(argB);'
            . " })(window, document, '" . self::TRACKER_URL . "');";
    }
}
