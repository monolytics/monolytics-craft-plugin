<?php

declare(strict_types=1);

namespace monolytics\monolytics\models;

use craft\base\Model;

final class Settings extends Model
{
    public string $domainCode = '';
    public bool $waitForConsent = false;

    protected function defineRules(): array
    {
        return [
            ['domainCode', 'trim'],
            ['waitForConsent', 'boolean'],
        ];
    }
}
